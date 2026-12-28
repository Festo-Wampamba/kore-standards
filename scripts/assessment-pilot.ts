import { loadComparison, saveCard } from "@/features/recruitment/panel/data"
import { PanelCardTable } from "@/drizzle/schema"
import { accessRoom, purgeExpiredRooms, roomCommand } from "@/features/recruitment/room"
import { interviewCalendarBooking, buildInterviewCalendar } from "@/features/recruitment/calendar"
import { planSchema } from "@/features/recruitment/plan-input"
import { updatePlan, candidatePlan } from "@/features/recruitment/plans"
import { deliverInterviews } from "@/features/recruitment/notifications"
import { discoverTalent } from "@/features/recruitment/discovery"
import { changeCandidate, candidateBookingResponse, candidateUpdates } from "@/features/recruitment/workflow"
// Run only via assessment-pilot.sh against its disposable, network-isolated Postgres.
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { setTimeout as wait } from "node:timers/promises"
import { loadReviewDesk } from "@/features/recruitment/desk-data"
import { readTalentIntelligence } from "@/features/admin/intelligence"
import { db } from "@/drizzle/db"
import { JobListingTable, OrganizationTable, UserTable } from "@/drizzle/schema"
import { toggleJobListingStatusAtomically as publish } from "@/features/jobListings/db/transactionalJobListings"
import { insertJobListingApplication as apply } from "@/features/jobListingApplications/db/JobListingApplications"
import { saveResume } from "@/features/users/db/resumes"
import type { Actor } from "@/features/recruitment/access"
import { requestReview, reviewQueue, verifyVacancy, candidates } from "@/features/recruitment/workflow"
import { candidateTransition, candidateHistory, preparationSource, reviewerTransition } from "@/features/vetting/workflow"
import { evidenceGuide } from "@/features/vetting/evidence"
import { interviewConsent } from "@/features/vetting/types"
import { candidateInput, reviewInput } from "@/features/vetting/validation"

async function simulate() {
  assert.equal(process.env.DB_HOST, "127.0.0.1")
  assert.equal(process.env.DB_NAME, "kore_assessment_synthetic_test")
  assert.equal(process.env.CLERK_SECRET_KEY, "synthetic-only")
  const orgId = "zitadel_" + randomUUID(), jobId = randomUUID()
  const verifier: Actor = { userId: randomUUID(), orgId: undefined, request: false, stage: false,
    rate: false, reviewer: false, verifier: true }
  const reviewer = { ...verifier, userId: randomUUID(), verifier: false, reviewer: true }
  const employer = { ...verifier, userId: randomUUID(), orgId, verifier: false, request: true, stage: true, rate: true }
  await db.insert(OrganizationTable).values({ id: orgId, name: "Synthetic Entebbe Cooperative" })
  await db.insert(JobListingTable).values({
    id: jobId, organizationId: orgId, title: "Junior accountant", type: "full-time",
    description: "Reconcile mobile money receipts against the cashbook. Investigate duplicate payments. Explain discrepancies to cooperative members.",
    district: "Wakiso", city: "Entebbe", experienceLevel: "junior", locationRequirement: "hybrid",
    wage: 2000000, wageInterval: "monthly",
  })
  const note = "Synthetic vacancy and role requirements checked"
  assert.ok(await requestReview(employer, jobId, note))
  const token = (await reviewQueue(verifier)).find(r => r.job.id === jobId)?.job.reviewToken
  assert.ok(token)
  assert.ok(await verifyVacancy(verifier, jobId, orgId, { action: "approve", token, note, reviewer: reviewer.userId }))
  assert.ok((await publish({ id: jobId, organizationId: orgId, maxPublished: 1 })).ok)
  const shortlist = () => candidates(employer, jobId, "employer")
  const consent = { jobId, consent: true, consentVersion: interviewConsent }
  const answers = [
    "The statement shows UGX 105,000 against UGX 90,000 in the cashbook. I would verify the repeated B08 and missing C21 with the provider before changing the ledger.",
    "At our savings group I reduced duplicate payments by 20% using Excel.",
    "During power cuts I used a paper ledger and called the treasurer.",
  ]
  const responses = [
    "I compare the closing balance against the independent statement.",
    "I compared ten duplicate payments in May with eight in June.",
    "I asked the treasurer to sign the paper record before entering it online.",
  ]
  const writtenId = randomUUID()
  for (const candidateId of [randomUUID(), writtenId]) {
    const written = candidateId === writtenId
    await db.insert(UserTable).values({ id: candidateId, email: candidateId + "@example.org", name: "Synthetic applicant", imageUrl: "" })
    await saveResume(candidateId, Buffer.from("Synthetic accounting CV fixture"))
    assert.equal(await apply({ jobListingId: jobId, userId: candidateId, coverLetter: "Excel and cashbook reconciliation" }), "created")
    const act = (data: unknown) => candidateTransition(candidateId, candidateInput.parse(data))
    let attempt = await act({ ...consent, action: written ? "start" : "human" })
    assert.ok(attempt)
    assert.equal(attempt.questions[0].sample?.skill, "Mobile money reconciliation")
    const attemptId = attempt.id
    const identity = { candidateId, jobId, attemptId }
    assert.equal(await preparationSource(reviewer, { ...identity, revision: attempt.revision }), null)
    if (written) {
      assert.equal(attempt.model, "local-minilm-vetting-v2")
      const saved = await act({ action: "save", jobId, attemptId, revision: attempt.revision, answers, responses: ["","",""] })
      assert.ok(saved && saved.followUps.length === 3 && saved.followUps.every(Boolean))
      attempt = await act({ action: "submit", jobId, attemptId, revision: saved.revision, answers, responses })
      assert.equal(attempt?.status, "submitted")
      const request = { ...identity, revision: attempt.revision }
      assert.equal(await preparationSource(employer, request), null)
      const source = await preparationSource(reviewer, request)
      assert.ok(source)
      const guide = await evidenceGuide(source)
      assert.equal(guide.method, "Local semantic search")
      assert.equal(guide.passages.length, 3)
      guide.passages.forEach(({ excerpt }, i) => assert.ok(excerpt && [answers[i], responses[i]].some(text => text.includes(excerpt))))
      console.log(guide.method, "3 source-bound passages")
    } else assert.equal(attempt.status, "human")
    assert.equal((await shortlist()).length, 0)
    const review = (data: unknown) => reviewerTransition(reviewer, reviewInput.parse(data))
    const desk = await loadReviewDesk(reviewer)
    assert.equal(desk.cases.find(c => c.candidateId === candidateId)?.stage, "submitted")
    assert.equal((await loadReviewDesk({ ...reviewer, userId: randomUUID() })).cases.length, 0)
    const time = Date.now() + 1500
    assert.ok(await review({ ...identity, action: "schedule", revision: attempt.revision,
      scheduledAt: new Date(time).toISOString(), instructions: "Simulated Kampala time interview" }))
    const [booked] = await candidateHistory(jobId, candidateId)
    assert.equal(booked.status, "scheduled")
    const decision = written ? "advance" : "decline"
    const result = { ...identity, action: "review", revision: booked.revision, decision,
      liveConfirmed: true, reason: written ? "Reconciliation demonstrated in the simulation" : "Simulation omitted independent checks",
      feedback: "Document the independent balance check and handover.",
      evidence: (written ? [4,3,3] : [2,2,1]).map((points, i) => ({ points,
        evidence: written ? responses[i] : ["No balance comparison", "Missing baseline figures", "Handover unclear"][i] })) }
    assert.equal(await review(result), false)
    await wait(Math.max(0, time - Date.now()) + 50)
    assert.ok(await review(result))
    assert.equal(await review(result), false)
    const [view] = await candidateHistory(jobId, candidateId)
    assert.equal(view.score, written ? 83 : 42)
    assert.equal(view.decision, decision)
    assert.equal(view.feedback, result.feedback)
    assert.ok(!("reason" in view || "evidence" in view))
    console.log(written ? "Written" : "Human only", view.score, decision)
    if (!written) assert.equal((await act({ ...consent, action: "reassess", attemptId }))?.status, "human")
  }
  const open = (await loadReviewDesk(reviewer)).cases
  assert.equal(open.length, 1)
  assert.notEqual(open[0].candidateId, writtenId)
  const report = await readTalentIntelligence()
  assert.equal(report.stats.applications, 2)
  assert.equal(report.stats.reviewed, 1)
  assert.equal(report.stats.pending, 1)
  assert.equal(report.outcomes.advance, 1)
  assert.equal(report.districts[0].district, "Wakiso")
  assert.ok(!JSON.stringify(report).includes(writtenId))
  console.log("Reviewer assignment, reassessment and Wakiso intelligence confirmed")
  const [profile, extra] = await discoverTalent(employer)
  assert.ok(profile?.verified, "Reviewed introduction should be verified")
  assert.ok(profile.match.matched.includes("Reconciliation"), "Reconcile should match reconciliation")
  assert.equal(extra, undefined)
  assert.equal(profile.userId, writtenId)
  assert.ok(!("answers" in profile || "evidence" in profile || "reviewNote" in profile))
  const invitation = { action:"schedule", version:0, candidateId:writtenId,
    message:"Meet the synthetic interview panel in Entebbe.", scheduledAt:new Date(Date.now()+86400000) } as const
  const candidate = { ...verifier, userId:writtenId, verifier:false }
  await db.insert(UserTable).values({id:employer.userId,name:"Synthetic recruiter",email:"recruiter@example.org",imageUrl:""})
  const availabilityOffer = planSchema.parse({action:"availability",first:"2099-06-01T10:00",second:"",third:"",mail:"yes"})
  assert.ok(await updatePlan(candidate,jobId,availabilityOffer))
  assert.equal(await updatePlan(candidate,jobId,{action:"availability",first:"2099-06-01T10:00",second:"2099-06-01T10:15",third:""}),false)
  const save = {action:"save_pool",candidateId:writtenId,pool:"Wakiso finance"} as const
  assert.equal(await updatePlan({...employer,orgId:randomUUID()},jobId,save),false)
  assert.equal(await updatePlan(candidate,jobId,save),false)
  assert.ok(await updatePlan(employer,jobId,save))
  assert.ok(await updatePlan(employer,jobId,{action:"subscribe",candidateId:writtenId}))
  assert.deepEqual(await candidatePlan(jobId,writtenId),{slots:["2099-06-01T10:00"],mail:true})
  assert.deepEqual((await discoverTalent(employer))[0].pools,["Wakiso finance"])
  assert.ok(await updatePlan(employer,jobId,{...save,action:"remove_pool"}))
  assert.deepEqual((await discoverTalent(employer))[0].pools,[])
  const inbox = new Map<string,string>()
  const dispatch = async (allowed=true, offset=0) => deliverInterviews(new Date(Date.now()+offset),"https://example.org",{
    async send(email) {
      assert.doesNotMatch(email.text,/synthetic interview panel|one hour later/)
      assert.ok(!inbox.has(email.idempotencyKey))
      inbox.set(email.idempotencyKey,email.subject)
      return true
    }
  },async () => allowed)
  assert.ok(await changeCandidate(employer,jobId,invitation))
  assert.deepEqual(await dispatch(),{sent:1,failed:0})
  assert.deepEqual(await dispatch(),{sent:0,failed:0})
  assert.ok(await candidateBookingResponse(candidate,jobId,{action:"request_change",version:1,candidateId:writtenId,
    message:"Could we meet one hour later?"}))
  assert.deepEqual(await dispatch(false),{sent:0,failed:0})
  assert.deepEqual(await dispatch(),{sent:1,failed:0})
  assert.ok(await changeCandidate(employer,jobId,{...invitation,version:2,scheduledAt:new Date(invitation.scheduledAt.getTime()+3600000)}))
  assert.deepEqual(await dispatch(),{sent:1,failed:0})
  assert.ok(await candidateBookingResponse(candidate,jobId,{action:"confirm",version:3,candidateId:writtenId,
    message:"I confirm this new time."}))
  assert.equal((await candidateUpdates(writtenId,jobId))[0].kind,"candidate_confirmed")
  assert.equal((await discoverTalent(employer))[0].events[0].kind,"candidate_confirmed")
  assert.deepEqual(await dispatch(),{sent:1,failed:0})
  const booking = await interviewCalendarBooking(candidate,jobId,writtenId)
  assert.ok(booking)
  assert.equal(booking.scheduledAt.getTime(),invitation.scheduledAt.getTime()+3600000)
  assert.match(buildInterviewCalendar(booking),/BEGIN:VEVENT/)
  assert.deepEqual(await interviewCalendarBooking(employer,jobId,writtenId),booking)
  assert.equal(await interviewCalendarBooking({...employer,orgId:randomUUID()},jobId,writtenId),null)
  const room = {jobId,candidateId:writtenId,version:4}
  const start = booking.scheduledAt
  const end = new Date(start.getTime()+1800000)
  assert.equal((await accessRoom(candidate,room))?.open,false)
  const prompt = {action:"prompt",text:"Reconcile the UGX receipts.",revision:0} as const
  assert.equal(await accessRoom(employer,room,prompt),null)
  assert.equal(await accessRoom({...employer,userId:randomUUID()},room,undefined,start),null)
  assert.equal(await accessRoom({...employer,orgId:randomUUID()},room,undefined,start),null)
  assert.equal(await accessRoom(candidate,{...room,version:2},undefined,start),null)
  assert.equal(await accessRoom(candidate,room,prompt,start),null)
  assert.equal(roomCommand.safeParse({...prompt,role:"employer"}).success,false)
  const offer = {action:"offer",sdp:"v=0\r\nsynthetic"} as const
  assert.equal(await accessRoom(candidate,room,offer,start),null)
  assert.ok(await accessRoom(employer,room,offer,start))
  assert.equal((await accessRoom(candidate,room,undefined,start))?.offer,offer.sdp)
  assert.ok(await accessRoom(candidate,room,{action:"answer",sdp:offer.sdp},start))
  assert.ok(await accessRoom(employer,room,prompt,start))
  const answer = {action:"response",text:"UGX 450,000 reconciled.",revision:1} as const
  const attempts = await Promise.all([1,2].map(()=>accessRoom(candidate,room,answer,start)))
  assert.equal(attempts.filter(Boolean).length,1)
  assert.equal((await accessRoom(employer,room,undefined,start))?.response,answer.text)
  assert.equal(await accessRoom(employer,room,{...prompt,revision:2},start),null)
  assert.equal((await accessRoom(candidate,room,{action:"leave"},start))?.offer,null)
  assert.equal(await accessRoom(employer,room,undefined,end),null)
  assert.equal(await purgeExpiredRooms(end),1)
  assert.ok(await accessRoom(employer,room,offer,start))
  console.log("Room boundaries, assessment concurrency, signalling and expiry passed")
  assert.deepEqual(await dispatch(true,7200000),{sent:1,failed:0})
  assert.deepEqual(await dispatch(true,7200000),{sent:0,failed:0})
  assert.ok(await changeCandidate(employer,jobId,{action:"cancel",version:4,candidateId:writtenId,message:"Interview cancelled for rehearsal."}))
  assert.deepEqual(await dispatch(),{sent:1,failed:0})
  assert.deepEqual(await dispatch(true,7200000),{sent:0,failed:0})
  assert.equal(await interviewCalendarBooking(candidate,jobId,writtenId),null)
  assert.equal(await accessRoom(candidate,room,undefined,start),null)
  assert.equal(await purgeExpiredRooms(end),0)
  assert.deepEqual([...inbox.values()],["KORE interview booking updated","KORE interview time change requested",
    "KORE interview booking updated","KORE interview confirmed","KORE interview reminder","KORE interview cancelled"])
  console.log("Availability, pool isolation and six private test notifications passed")
  console.log("Verified introduction, recommendation, time change and confirmation passed")
  const list = await shortlist()
  assert.deepEqual(list.map(c => c.userId), [writtenId])
  assert.ok(["answers", "responses", "reason", "feedback", "evidence"].every(k => !(k in list[0])))
  console.log("Employer visibility confirmed. One introduction, one private reassessment.")
  const colleague = {...employer,userId:randomUUID(),stage:false}
  await db.insert(UserTable).values({id:colleague.userId,name:"Second panelist",email:"panel@example.org",imageUrl:""})
  const card = {jobListingId:jobId,userId:writtenId,technical:4,communication:3,problemSolving:5,
    evidence:"Matched all receipts and explained how to account for a duplicate.",recommendation:"advance"} as const
  assert.equal(await saveCard(employer,card),false)
  const live = new Date(Date.now()+3000)
  assert.ok(await changeCandidate(employer,jobId,{...invitation,scheduledAt:live,version:5}))
  assert.ok(await candidateBookingResponse(candidate,jobId,{action:"confirm",version:6,candidateId:writtenId,message:"I confirm this appointment."}))
  await wait(Math.max(0,live.getTime()-Date.now()+50))
  assert.ok(await changeCandidate(employer,jobId,{action:"interviewed",version:7,candidateId:writtenId,confirmed:"yes",message:"Thank you for completing the interview."}))
  assert.equal(await saveCard({...employer,orgId:randomUUID()},card),false)
  assert.equal(await saveCard({...employer,userId:writtenId},card),false)
  assert.ok(await saveCard(employer,card))
  assert.ok(await saveCard(colleague,{...card,technical:3,recommendation:"discuss"}))
  const cards = await db.select().from(PanelCardTable)
  assert.equal(cards.length,2)
  const comparison = await loadComparison(employer,jobId)
  assert.equal(comparison?.jobListingId,jobId)
  assert.equal(comparison?.candidates.length,1)
  assert.equal(comparison?.candidates[0].cards.length,2)
  assert.equal(await loadComparison({...employer,orgId:randomUUID()},jobId),null)
  assert.equal(await loadComparison(candidate,jobId),null)
  assert.equal((await shortlist())[0].stage,"interviewed")
  assert.ok(!JSON.stringify(await candidateUpdates(writtenId,jobId)).includes(card.evidence))
  assert.ok(await changeCandidate(employer,jobId,{action:"hired",version:8,candidateId:writtenId,confirmed:"yes",message:"We would like to offer you the position."}))
  assert.equal(await saveCard(employer,card),false)
  assert.equal((await shortlist())[0].stage,"hired")
  console.log("Independent panel evidence, privacy and human hiring decision passed")
}

simulate().finally(() => db.$client.end()).catch(error => {
  console.error(error instanceof assert.AssertionError ? error : error.name)
  process.exitCode = 1
})
