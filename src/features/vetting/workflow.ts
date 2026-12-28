import { practicalVersion } from "./practical"
import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  InterviewTable as attempts, JobListingApplicationTable as apps,
  JobListingTable as jobs, OrganizationTable as orgs,
} from "@/drizzle/schema"
import type { Actor } from "@/features/recruitment/access"
import { buildInterview, followUp } from "./questions"
import { scoreCard, type CandidateInput, type ReviewInput } from "./validation"
import { interviewConsent, type CandidateAttempt } from "./types"

type Attempt = typeof attempts.$inferSelect
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
const key = (id: string, user: string) => and(eq(apps.jobListingId, id), eq(apps.userId, user))
const byApplication = (id: string, user: string) =>
  and(eq(attempts.jobListingId, id), eq(attempts.userId, user))

export function candidateView(row: Attempt): CandidateAttempt {
  return {
    id: row.id, version: row.version, revision: row.updatedAt.getTime(), status: row.status,
    questions: row.questions, answers: row.answers, responses: row.responses, followUps: row.followUps,
    scheduledAt: row.scheduledAt?.toISOString() ?? null, instructions: row.instructions,
    score: row.score, feedback: row.feedback, decision: row.decision, model: row.model,
  }
}

export async function candidateHistory(jobId: string, userId: string) {
  const rows = await db.select().from(attempts).where(byApplication(jobId, userId)).orderBy(desc(attempts.version))
  return rows.map(candidateView)
}

// Serialize every transition, including creation of the first attempt, on the application.
async function lockedCase(tx: Tx, jobId: string, userId: string) {
  const [row] = await tx.select({ job: jobs, application: apps }).from(apps)
    .innerJoin(jobs, eq(jobs.id, apps.jobListingId)).innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .where(and(key(jobId, userId), isNotNull(jobs.approvedAt), isNotNull(orgs.verifiedAt)))
    .for("update", { of: apps })
  if (!row || row.application.introducedAt) return null
  const [latest] = await tx.select().from(attempts).where(byApplication(jobId, userId))
    .orderBy(desc(attempts.version)).limit(1)
  return { ...row, latest }
}

function updateAttempt(tx: Tx, row: Attempt, values: Partial<Attempt>) {
  const updatedAt = new Date(Math.max(Date.now(), row.updatedAt.getTime() + 1))
  return tx.update(attempts).set({ ...values, updatedAt }).where(eq(attempts.id, row.id)).returning()
}

export async function candidateTransition(userId: string, input: CandidateInput) {
  return db.transaction(async tx => {
    const data = await lockedCase(tx, input.jobId, userId)
    if (!data) return null
    const { job, application, latest } = data
    if (latest?.id !== input.attemptId || !job.approvedAt) return null
    if (input.action === "reassess") {
      if (latest?.decision !== "decline" || application.stage !== "denied") return null
      await tx.update(apps).set({ stage: "applied", reviewedBy: null, reviewNote: null, rating: null })
        .where(key(input.jobId, userId))
    } else if (application.stage !== "applied" || application.reviewedBy) return null

    if (latest?.status === "draft") {
      if (!("revision" in input) || input.revision !== latest.updatedAt.getTime()) return null
      if (input.action === "human") {
        const [row] = await updateAttempt(tx, latest, { status: "human", submittedAt: new Date(),
          answers: ["","",""], followUps: ["","",""], responses: ["","",""] })
        return candidateView(row)
      }
      if (input.action !== "save" && input.action !== "submit") return null
      const answers = input.answers.map(answer => answer.trim())
      const responses = input.responses.map(answer => answer.trim())
      const changed = answers.map((value, i) => latest.answers[i] !== value)
      if (input.action === "submit") {
        if (changed.some(Boolean) || answers.some((v,i) => !v || !latest.followUps[i] || !responses[i])) return null
        const [row] = await updateAttempt(tx, latest, { status: "submitted", responses, submittedAt: new Date() })
        return candidateView(row)
      }
      const followUps = await Promise.all(answers.map(async (value, i) => {
        if (!changed[i]) return latest.followUps[i]
        responses[i] = ""
        return value ? followUp(latest.questions[i], value) : ""
      }))
      const [row] = await updateAttempt(tx, latest, { answers, followUps, responses })
      return candidateView(row)
    }

    if (input.action === "save" || input.action === "submit") return null
    if (latest && latest.decision !== "retry" && input.action !== "reassess") return null
    const role = { title: job.title, description: job.description, approvedAt: job.approvedAt.toISOString(),
      experienceLevel: job.experienceLevel, locationRequirement: job.locationRequirement, city: job.city, district: job.district }
    const { questions, model } = await buildInterview(role)
    if (questions.length !== 3) throw new Error("Interview generation unavailable")
    const human = input.action !== "start"
    const [created] = await tx.insert(attempts).values({
      jobListingId: job.id, userId, role, version: (latest?.version ?? 0) + 1,
      consentAt: new Date(), consentVersion: input.consentVersion ?? "kore-consent-v1", rubricVersion: practicalVersion,
      status: human ? "human" : "draft", submittedAt: human ? new Date() : null, questions, model,
      answers: ["","",""], followUps: ["","",""], responses: ["","",""],
    }).returning()
    return candidateView(created)
  })
}

export async function reviewerHistory(a: Actor, jobId: string, userId: string) {
  if (!a.reviewer || a.userId === userId) return []
  return db.select({ attempt: attempts, ready: sql<boolean>`coalesce(${attempts.scheduledAt} <= now(), false)` }).from(attempts)
    .innerJoin(jobs, eq(jobs.id, attempts.jobListingId))
    .where(and(byApplication(jobId, userId), eq(jobs.reviewerId, a.userId), isNotNull(attempts.submittedAt)))
    .orderBy(desc(attempts.version))
}

// Use the current assigned review only. Never send draft or historical answers for analysis.
export async function preparationSource(a: Actor, input: Pick<ReviewInput, "jobId" | "candidateId" | "attemptId" | "revision">) {
  if (!a.reviewer || a.userId === input.candidateId) return null
  const [row] = await db.select({ questions: attempts.questions, answers: attempts.answers,
    responses: attempts.responses, id: attempts.id, updatedAt: attempts.updatedAt,
    organizationId: jobs.organizationId, status: attempts.status, consentVersion: attempts.consentVersion }).from(attempts)
    .innerJoin(jobs, eq(jobs.id, attempts.jobListingId))
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .innerJoin(apps, key(input.jobId, input.candidateId))
    .where(and(byApplication(input.jobId, input.candidateId), eq(jobs.reviewerId, a.userId),
      isNotNull(jobs.approvedAt), isNotNull(orgs.verifiedAt), eq(apps.stage, "applied"),
      isNull(apps.reviewedBy), isNull(apps.introducedAt)))
    .orderBy(desc(attempts.version)).limit(1)
  if (!row || row.consentVersion !== interviewConsent || row.id !== input.attemptId || row.organizationId === a.orgId ||
      row.updatedAt.getTime() !== input.revision || !["submitted", "scheduled"].includes(row.status) ||
      !row.answers.some(Boolean)) return null
  return { questions: row.questions, answers: row.answers, responses: row.responses }
}

export async function reviewerTransition(a: Actor, input: ReviewInput) {
  if (!a.reviewer || a.userId === input.candidateId) return false
  return db.transaction(async tx => {
    const data = await lockedCase(tx, input.jobId, input.candidateId)
    if (!data || data.job.reviewerId !== a.userId || data.job.organizationId === a.orgId ||
        data.application.reviewedBy || data.application.stage !== "applied") return false
    const row = data.latest
    if (!row || row.id !== input.attemptId || row.updatedAt.getTime() !== input.revision ||
        !["submitted","human","scheduled"].includes(row.status)) return false
    if (input.action === "schedule") {
      const scheduledAt = new Date(input.scheduledAt)
      if (scheduledAt.getTime() <= Date.now()) return false
      await updateAttempt(tx, row, { status: "scheduled", scheduledAt, instructions: input.instructions, scheduledBy: a.userId })
      return true
    }
    if (row.status !== "scheduled" || !row.scheduledAt || row.scheduledAt.getTime() > Date.now() || !input.liveConfirmed) return false
    const { decision, evidence, reason, feedback } = input
    if (decision === "advance" && !data.application.resumeFileKey) return false
    const { score } = scoreCard(evidence)
    await updateAttempt(tx, row, { status: "reviewed", score, evidence, reason, feedback, decision,
      reviewedAt: new Date(), reviewerId: a.userId })
    if (decision !== "retry") {
      const advance = decision === "advance"
      await tx.update(apps).set({ reviewedBy: a.userId, reviewNote: reason,
        stage: advance ? "interested" : "denied", introducedAt: advance ? new Date() : null,
        rating: advance ? Math.max(1, Math.round(score / 20)) : null,
      }).where(key(input.jobId, input.candidateId))
    }
    return true
  })
}
