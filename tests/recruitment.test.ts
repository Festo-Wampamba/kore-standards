import { randomUUID } from "node:crypto"
import test from "node:test"
import assert from "node:assert/strict"
import { and, eq, inArray } from "drizzle-orm"
import type { Actor } from "../src/features/recruitment/access"

test("verification, independent reviewer assignment, introduction and employer isolation", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { OrganizationTable: orgs, JobListingTable: jobs, UserTable: users, JobListingApplicationTable: apps } = await import("../src/drizzle/schema")
  const { requestReview, verifyVacancy, reviewQueue, candidates, submittedFile, changeCandidate, changeSchema } = await import("../src/features/recruitment/workflow")
  const { publicVacancy } = await import("../src/features/recruitment/visibility")
  const { toggleJobListingStatusAtomically: publish } = await import("../src/features/jobListings/db/transactionalJobListings")
  const { insertJobListingApplication: apply } = await import("../src/features/jobListingApplications/db/JobListingApplications")
  const { saveResume } = await import("../src/features/users/db/resumes")
  const [organizationId, id, candidateId, other] = Array.from({length:4}, () => randomUUID())
  const employer: Actor = { userId: randomUUID(), orgId: organizationId, request: true, stage: true, rate: true, reviewer: false, verifier: false }
  const staff: Actor = { userId: randomUUID(), orgId: undefined, request: false, stage: false, rate: false, reviewer: false, verifier: true }
  const reviewer = { ...staff, verifier: false, reviewer: true, userId: randomUUID() }
  const outsider = { ...employer, orgId: randomUUID(), userId: randomUUID() }
  t.after(async () => {
    await db.delete(orgs).where(eq(orgs.id, organizationId))
    await db.delete(users).where(inArray(users.id, [candidateId, other]))
    await db.$client.end()
  })
  await db.insert(orgs).values({ id: organizationId, name: "QA employer" })
  await db.insert(jobs).values({ id, organizationId, title: "Kampala role", description: "QA only", type: "contract", experienceLevel: "junior", locationRequirement: "hybrid", city: "Kampala", district: "Kampala" })
  const posting = { id, organizationId, maxPublished: 1 }
  assert.deepEqual(await publish(posting), { ok: false, reason: "unverified" })
  const note = "Test evidence checked"
  assert.equal(await requestReview(outsider, id, note), false)
  assert.ok(await requestReview(employer, id, note))
  assert.equal(await requestReview(employer, id, note), false)
  const token = async () => (await reviewQueue(staff)).find(r => r.job.id === id)!.job.reviewToken!
  const first = await token()
  const decision = { action: "approve", token: first, note, reviewer: reviewer.userId } as const
  assert.equal(await verifyVacancy({ ...employer, verifier: true }, id, organizationId, decision), false)
  assert.ok(await verifyVacancy(staff, id, organizationId, { action: "return", token: first, note }))
  assert.ok(await requestReview(employer, id, note))
  assert.equal(await verifyVacancy(staff, id, organizationId, decision), false)
  assert.ok(await verifyVacancy(staff, id, organizationId, { ...decision, token: await token() }))
  assert.ok((await publish(posting)).ok)
  const visible = await db.query.JobListingTable.findMany({ where: publicVacancy(), columns: { id: true } })
  assert.ok(visible.some(row => row.id === id))
  for (const userId of [candidateId, other]) {
    await db.insert(users).values({ id: userId, email: userId + "@example.org", name: "Test", imageUrl: "" })
    await saveResume(userId, Buffer.from("submitted"))
    assert.equal(await apply({ jobListingId: id, userId }), "created")
    await saveResume(userId, Buffer.from("replacement"))
  }
  assert.equal((await candidates(employer, id, "employer")).length, 0)
  assert.equal(await submittedFile(employer, id, candidateId, "employer"), undefined)
  assert.equal((await candidates({ ...reviewer, userId: other }, id, "review")).length, 0)
  assert.equal((await candidates(reviewer, id, "review")).length, 2)
  assert.equal((await submittedFile(reviewer, id, candidateId, "review"))?.toString(), "submitted")
  assert.equal(changeSchema.safeParse({ action: "introduce", candidateId, rating: 4, note }).success, false)
  const { candidateTransition: act, candidateHistory, reviewerHistory, preparationSource, reviewerTransition: review } =
    await import("../src/features/vetting/workflow")
  const { reviewInput } = await import("../src/features/vetting/validation")
  const { InterviewTable: interviews } = await import("../src/drizzle/schema")
  const start = { action:"start", jobId:id, consent:true, consentVersion:"kore-consent-v2" } as const
  assert.equal(await act(outsider.userId,start),null)
  const draft = await act(candidateId,start)
  assert.ok(draft)
  assert.equal(draft.questions[0].sample?.skill, "Work planning and handover")
  assert.equal(await act(candidateId,start),null)
  assert.deepEqual(await reviewerHistory(reviewer,id,candidateId),[])
  const save = { action:"save" as const, jobId:id, attemptId:draft.id, revision:draft.revision,
    answers:["I compared data","I helped the team","I recorded 3 changes"], responses:["","",""] }
  assert.equal(await preparationSource(reviewer,{...save,candidateId}),null)
  assert.equal(await act(other,save),null)
  assert.equal(await act(candidateId,{...save,action:"submit"}),null)
  const saved = await act(candidateId,save)
  assert.ok(saved && saved.followUps.every(Boolean))
  assert.equal(await act(candidateId,save),null)
  const submit = {...save, action:"submit" as const, revision:saved.revision, responses:[note,note,note]}
  const submitted = await Promise.all([act(candidateId,submit),act(candidateId,submit)])
  assert.equal(submitted.filter(Boolean).length,1)
  assert.deepEqual(await reviewerHistory({...reviewer,userId:other},id,candidateId),[])
  assert.equal((await reviewerHistory(reviewer,id,candidateId)).length,1)
  const [written] = await candidateHistory(id,candidateId)
  assert.deepEqual(written.questions[0].sample, draft.questions[0].sample)
  const [assigned] = await reviewerHistory(reviewer, id, candidateId)
  assert.equal(assigned.attempt.rubricVersion, "kore-practical-v3")
  assert.deepEqual(assigned.attempt.questions[0].sample, draft.questions[0].sample)
  const request = {candidateId,jobId:id,attemptId:written.id,revision:written.revision}
  const consentChange = (version:string) => db.update(interviews)
    .set({consentVersion:version,updatedAt:new Date(written.revision)}).where(eq(interviews.id,written.id))
  await consentChange("kore-consent-v1")
  assert.equal(await preparationSource(reviewer,request),null)
  await consentChange("kore-consent-v2")
  assert.ok(await preparationSource(reviewer,request))
  async function conduct(user:string, decision:"advance"|"retry"|"decline") {
    const [attempt] = await candidateHistory(id,user)
    const identity = {candidateId:user, jobId:id, attemptId:attempt.id, revision:attempt.revision}
    const guide = await preparationSource(reviewer, identity)
    assert.equal(Boolean(guide), attempt.answers.some(Boolean))
    if (guide) {
      assert.deepEqual(Object.keys(guide).sort(), ["answers", "questions", "responses"])
      assert.equal(await preparationSource({...reviewer,userId:other},identity),null)
      assert.equal(await preparationSource({...reviewer,orgId:organizationId},identity),null)
      assert.equal(await preparationSource(employer,identity),null)
      assert.equal(await preparationSource(reviewer,{...identity,revision:0}),null)
    }
    const schedule = {...identity,action:"schedule" as const,scheduledAt:new Date(Date.now()+3600000).toISOString(),instructions:note}
    const result = {...identity,action:"review" as const,decision,reason:note,feedback:"Specific feedback for the candidate",
      liveConfirmed:true as const,evidence:[3,3,3].map(points=>({points,evidence:note}))}
    assert.ok(reviewInput.safeParse(result).success)
    assert.ok(!reviewInput.safeParse({...result,liveConfirmed:false}).success)
    assert.ok(!reviewInput.safeParse({...result,evidence:[]}).success)
    assert.equal(await review(reviewer,result),false)
    assert.equal(await review({...reviewer,userId:outsider.userId},schedule),false)
    assert.equal(await review({...reviewer,orgId:organizationId},schedule),false)
    assert.ok(await review(reviewer,schedule))
    const [booked] = await candidateHistory(id,user)
    assert.equal(booked.status,"scheduled")
    assert.equal(await preparationSource(reviewer,identity),null)
    assert.equal(await review(reviewer,{...result,revision:booked.revision}),false)
    const [elapsed] = await db.update(interviews).set({scheduledAt:new Date(Date.now()-60000)})
      .where(eq(interviews.id,attempt.id)).returning()
    const final = {...result,revision:elapsed.updatedAt.getTime()}
    const decisions = await Promise.all([review(reviewer,final),review(reviewer,final)])
    assert.equal(decisions.filter(Boolean).length,1)
    const [view] = await candidateHistory(id,user)
    assert.equal(view.score,75)
    assert.equal(view.decision,decision)
    assert.equal(view.feedback,result.feedback)
    assert.ok(!("reason" in view) && !("evidence" in view))
    return view.id
  }
  await conduct(candidateId,"advance")
  assert.equal(await act(candidateId,start),null)
  assert.equal((await act(other,{...start,action:"human"}))?.status,"human")
  const declined = await conduct(other,"decline")
  assert.equal(await act(other,{...start,attemptId:declined}),null)
  const reassessed = await act(other,{...start,action:"reassess",attemptId:declined})
  assert.equal(reassessed?.version,2)
  assert.equal(reassessed?.status,"human")
  const retry = await conduct(other,"retry")
  const next = await act(other,{...start,attemptId:retry})
  assert.ok(next)
  assert.equal(next.version,3)
  const switched = await act(other,{...start,action:"human",attemptId:next.id,revision:next.revision})
  assert.equal(switched?.status,"human")
  await conduct(other,"decline")
  assert.deepEqual((await candidateHistory(id,other)).map(r=>r.decision),["decline","retry","decline"])
  assert.equal((await candidates(reviewer, id, "review")).length, 0)
  assert.equal((await candidates(outsider, id, "employer")).length, 0)
  assert.equal((await candidates(employer, id, "employer")).length, 1)
  assert.equal(await submittedFile(outsider, id, candidateId, "employer"), undefined)
  assert.equal((await submittedFile(employer, id, candidateId, "employer"))?.toString(), "submitted")
  assert.equal(changeSchema.safeParse({ action: "rate", candidateId, rating: "" }).success, false)
  assert.equal(changeSchema.parse({ action: "rate", candidateId, rating: "3" }).action, "rate")
  const { candidateUpdates, employerHistory } = await import("../src/features/recruitment/workflow")
  const { HiringEventTable: events } = await import("../src/drizzle/schema")
  assert.equal(changeSchema.safeParse({ action:"stage", candidateId, stage:"hired" }).success,false)
  const fields = {candidateId, message:"Please meet the panel at the Kampala office.", version:"0"}
  const booking = { ...fields, action:"schedule", scheduledAt:"2099-01-18T09:30" }
  for (const scheduledAt of ["2099-02-30T10:00","2099-01-18T09:30Z","09:30",""]) {
    assert.equal(changeSchema.safeParse({...booking,scheduledAt}).success,false)
  }
  assert.equal(changeSchema.safeParse({...fields,action:"hired"}).success,false)
  assert.equal(changeSchema.safeParse({...booking,message:" "}).success,false)
  const schedule = changeSchema.parse(booking)
  assert.ok(schedule.action === "schedule")
  assert.equal(schedule.scheduledAt.toISOString(),"2099-01-18T06:30:00.000Z")
  const outcome = (action:"interviewed"|"hired"|"denied",version:number) =>
    ({action,candidateId,message:"Thank you for explaining your work.",confirmed:"yes",version} as const)
  assert.equal(await changeCandidate(outsider,id,schedule),false)
  assert.equal(await changeCandidate({...employer,stage:false},id,schedule),false)
  assert.equal(await changeCandidate({...employer,userId:candidateId},id,schedule),false)
  assert.equal(await changeCandidate(employer,id,{...schedule,candidateId:other}),false)
  assert.equal(await changeCandidate(employer,id,{...schedule,scheduledAt:new Date(0)}),false)
  assert.equal(await changeCandidate(employer,id,outcome("hired",0)),false)
  assert.equal(await changeCandidate(employer,id,outcome("interviewed",0)),false)
  const bookings = await Promise.all([changeCandidate(employer,id,schedule),changeCandidate(employer,id,schedule)])
  assert.equal(bookings.filter(Boolean).length,1)
  assert.equal(await changeCandidate(employer,id,outcome("interviewed",1)),false)
  assert.ok(await changeCandidate(employer,id,{...schedule,version:1,scheduledAt:new Date("2099-02-01")}))
  const cancel = {action:"cancel",version:2,candidateId,message:"The panel will arrange another date."} as const
  assert.ok(await changeCandidate(employer,id,cancel))
  assert.equal(await changeCandidate(employer,id,{...cancel,version:3}),false)
  assert.equal(await changeCandidate(employer,id,outcome("interviewed",3)),false)
  assert.ok(await changeCandidate(employer,id,{...schedule,version:3}))
  const [latest] = await candidateUpdates(candidateId,id)
  assert.equal(latest.version,4)
  assert.ok(!("actorId" in latest))
  assert.deepEqual(await candidateUpdates(other,id),[])
  assert.deepEqual(await employerHistory(outsider,id),[])
  assert.deepEqual(await employerHistory({...employer,stage:false,rate:false},id),[])
  await db.update(events).set({scheduledAt:new Date(Date.now()-60000)})
    .where(and(eq(events.jobListingId,id),eq(events.version,4)))
  assert.ok(await changeCandidate(employer,id,outcome("interviewed",4)))
  assert.equal(await changeCandidate(employer,id,{...schedule,version:5}),false)
  assert.equal(await changeCandidate(employer,id,outcome("denied",4)),false)
  const decisions = await Promise.all((["hired","denied"] as const).map(kind =>
    changeCandidate(employer,id,outcome(kind,5))))
  assert.equal(decisions.filter(Boolean).length,1)
  const final = decisions[0] ? "hired" : "denied"
  assert.equal(await changeCandidate(employer,id,outcome("denied",6)),false)
  const history = await employerHistory(employer,id)
  assert.deepEqual(history.map(r=>r.event.kind),[final,"interviewed","schedule","cancel","schedule","schedule"])
  assert.ok(history.every(r=>r.event.actorId===employer.userId))
  assert.equal((await candidateUpdates(candidateId,id))[0].kind,final)
  assert.ok(await changeCandidate(employer, id, { action: "rate", candidateId, rating: 5 }))
  const row = await db.query.JobListingApplicationTable.findFirst({ where: eq(apps.userId, candidateId) })
  assert.equal(row?.rating, 5)
  assert.equal(row?.stage, final)
  assert.equal(row?.reviewedBy, reviewer.userId)
  assert.equal(row?.stageChangedBy, employer.userId)
})
