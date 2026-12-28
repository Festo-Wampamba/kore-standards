import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import type { Actor } from "../src/features/recruitment/access"

test("discovery stays within introductions and keeps independent employer calendars consistent", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { OrganizationTable: orgs, JobListingTable: jobs, UserTable: users, JobListingApplicationTable: apps } =
    await import("../src/drizzle/schema")
  const { discoverTalent } = await import("../src/features/recruitment/discovery")
  const { changeCandidate, candidateBookingResponse, candidateUpdates } = await import("../src/features/recruitment/workflow")
  const [orgId, outside, job, second, third, alice, bob, waiting] = Array.from({length:8}, () => randomUUID())
  const employer: Actor = { userId: randomUUID(), orgId, stage:true, rate:false, request:false, reviewer:false, verifier:false }
  const other = { ...employer, orgId:outside, userId:randomUUID() }
  t.after(async () => {
    await db.delete(orgs).where(inArray(orgs.id, [orgId, outside]))
    await db.delete(users).where(inArray(users.id, [alice,bob,waiting]))
    await db.$client.end()
  })
  const now = new Date()
  await db.insert(orgs).values([orgId, outside].map(id => ({id,name:"Test cooperative",verifiedAt:now})))
  for (const id of [job,second,third]) {
    await db.insert(jobs).values({id,organizationId:id === third ? outside : orgId, title:"Accountant",description:"Excel and reconciliation",
      type:"contract",city:"Entebbe",district:"Wakiso",experienceLevel:"junior",locationRequirement:"hybrid",approvedAt:now,status:"published"})
  }
  for (const id of [alice,bob,waiting]) {
    await db.insert(users).values({id,name:"Test applicant",email:id+"@example.org",imageUrl:""})
  }
  for (const [jobListingId,userId] of [[job,alice],[second,bob],[job,waiting],[third,alice]]) {
    await db.insert(apps).values({ jobListingId,userId,stage:userId===waiting?"applied":"interested",
      coverLetter:jobListingId===third?"Confidential outside letter":"Excel",reviewNote:"Private reviewer notes",
      introducedAt:userId===waiting?null:now })
  }
  const profiles = await discoverTalent(employer)
  assert.deepEqual(profiles.map(p => p.userId).sort(), [alice,bob].sort())
  assert.ok(profiles.every(p => !p.verified && p.match.matched.includes("Excel")))
  assert.doesNotMatch(JSON.stringify(profiles), /Confidential outside letter|Private reviewer notes/)
  assert.equal((await discoverTalent({...employer,userId:alice})).length,1)
  assert.deepEqual(await discoverTalent({...employer,stage:false}),[])
  assert.deepEqual(await discoverTalent({...employer,orgId:undefined}),[])
  const book = (candidateId:string, minutes=0) => ({
    candidateId, action:"schedule" as const, scheduledAt:new Date(Date.UTC(2098,2,2,6,minutes)),
    message:"Interview at the Entebbe office.",version:0,
  })
  const sameTime = await Promise.all([changeCandidate(employer,job,book(alice)),changeCandidate(employer,second,book(bob))])
  assert.equal(sameTime.filter(Boolean).length,1)
  const [held,person,free,next] = sameTime[0] ? [job,alice,second,bob] : [second,bob,job,alice]
  assert.equal(await changeCandidate(employer,free,book(next,29)),false)
  assert.equal(await changeCandidate(employer,free,book(next,30)),true)
  assert.equal(await changeCandidate(other,third,book(alice,sameTime[0]?0:30)),false)
  assert.ok(await changeCandidate(employer,held,{action:"cancel",candidateId:person,version:1,message:"Released for the candidate."}))
  assert.ok(await changeCandidate(employer,free,{...book(next),version:1}))
  const candidate = { ...employer, userId:next, orgId:undefined, stage:false }
  const confirm = { action:"confirm", version:2, candidateId:next, message:"I can attend this interview." } as const
  assert.equal(await candidateBookingResponse(employer, free, confirm), false)
  const replies = await Promise.all([candidateBookingResponse(candidate, free, confirm),
    candidateBookingResponse(candidate, free, confirm)])
  assert.equal(replies.filter(Boolean).length, 1)
  assert.equal((await candidateUpdates(next, free))[0].kind,"candidate_confirmed")
  assert.equal(await changeCandidate(employer, held, {...book(person), version:2}), false)
  assert.ok(await changeCandidate(employer, free, {...book(next,60),version:3}))
  const request = {...confirm, action:"request_change", version:4, message:"Can we meet at 15:00 EAT instead?"} as const
  assert.ok(await candidateBookingResponse(candidate, free, request))
  assert.equal((await discoverTalent(employer)).find(p => p.jobId===free)?.events[0].kind, "candidate_change_requested")
  assert.ok(await changeCandidate(employer,free,{action:"cancel",candidateId:next,version:5,message:"The original interview has been cancelled."}))
  assert.equal(await candidateBookingResponse(candidate, free, request),false)
  await db.update(orgs).set({verifiedAt:null}).where(eq(orgs.id,orgId))
  assert.deepEqual(await discoverTalent(employer),[])
})
