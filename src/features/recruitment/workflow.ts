import { randomUUID } from "node:crypto"
import { and, desc, eq, isNotNull, isNull, ne, or } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  JobListingTable as jobs, JobListingApplicationTable as applications,
  UserTable as users, OrganizationTable as orgs, ResumeFileTable as files,
  HiringEventTable as events,
} from "@/drizzle/schema"
import type { Actor } from "./access"
import { z } from "zod"

const note = z.string().trim().min(10).max(1500)
const candidateId = z.string().min(1).max(255)
const hiringFields = {
  candidateId, message: note,
  version: z.string().regex(/^\d{1,9}$/).transform(Number),
}
const kampalaTime = z.iso.datetime({ local: true, precision: -1 })
  .refine(value => !value.endsWith("Z"))
  .transform(value => new Date(value + ":00+03:00"))
  .pipe(z.date())

export const changeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), note }),
  z.object({ action: z.literal("approve"), token: z.uuid(), note, reviewer: candidateId }),
  z.object({ action: z.literal("return"), token: z.uuid(), note }),
  z.strictObject({ action: z.literal("schedule"), ...hiringFields, scheduledAt: kampalaTime }),
  z.strictObject({ action: z.literal("cancel"), ...hiringFields }),
  z.strictObject({ action: z.enum(["interviewed", "hired", "denied"]), ...hiringFields, confirmed: z.literal("yes") }),
  z.object({ action: z.literal("rate"), candidateId, rating: z.union([z.number(), z.string().regex(/^[0-5]$/)]).transform(Number).pipe(z.number().int().min(0).max(5)) }),
])
type Change = z.infer<typeof changeSchema>
type Scope = "review" | "employer"

export async function requestReview(a: Actor, id: string, evidence: string) {
  if (!a.request || !a.orgId) return false
  const [row] = await db.update(jobs).set({
    reviewRequest: evidence, requestedBy: a.userId, reviewToken: randomUUID(), approvalNote: null,
  }).where(and(eq(jobs.id, id), eq(jobs.organizationId, a.orgId), isNull(jobs.approvedAt),
    isNull(jobs.reviewToken))).returning({ id: jobs.id })
  return !!row
}

export async function verifyVacancy(a: Actor, id: string, orgId: string,
  change: Extract<Change, { action: "approve" | "return" }>) {
  if (!a.verifier || a.orgId === orgId) return false
  return db.transaction(async tx => {
    await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.id, orgId)).for("update")
    const now = new Date()
    const [job] = await tx.update(jobs).set({
      reviewToken: null, approvalNote: change.note,
      approvedAt: change.action === "approve" ? now : null,
      approvedBy: change.action === "approve" ? a.userId : null,
      reviewerId: change.action === "approve" ? change.reviewer : null,
    }).where(and(eq(jobs.id, id), eq(jobs.organizationId, orgId), eq(jobs.reviewToken, change.token),
      ne(jobs.requestedBy, a.userId), isNull(jobs.approvedAt))).returning({ id: jobs.id })
    if (!job) return false
    if (change.action === "approve") {
      await tx.update(orgs).set({ verifiedAt: now, verifiedBy: a.userId })
        .where(and(eq(orgs.id, orgId), isNull(orgs.verifiedAt)))
    }
    return true
  })
}

function scopeWhere(a: Actor, id: string, scope: Scope) {
  const boundary = scope === "review"
    ? a.reviewer && and(eq(jobs.reviewerId, a.userId), isNull(applications.introducedAt),
      isNull(applications.reviewedBy), eq(applications.stage, "applied"))
    : (a.rate || a.stage) && a.orgId && and(eq(jobs.organizationId, a.orgId), isNotNull(applications.introducedAt))
  if (!boundary) return null
  return and(boundary, eq(jobs.id, id), isNotNull(jobs.approvedAt), isNotNull(orgs.verifiedAt),
    ne(applications.userId, a.userId))
}

export async function candidates(a: Actor, id: string, scope: Scope) {
  const where = scopeWhere(a, id, scope)
  if (!where) return []
  return db.select({
    userId: users.id, name: users.name, email: users.email, stage: applications.stage,
    rating: applications.rating, date: applications.createdAt, letter: applications.coverLetter,
    resume: isNotNull(applications.resumeFileKey).mapWith(Boolean),
  }).from(applications).innerJoin(jobs, eq(jobs.id, applications.jobListingId))
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId)).innerJoin(users, eq(users.id, applications.userId))
    .where(where).orderBy(desc(applications.introducedAt), desc(applications.createdAt))
}

export async function submittedFile(a: Actor, id: string, userId: string, scope: Scope) {
  const where = scopeWhere(a, id, scope)
  if (!where) return
  const [file] = await db.select({ content: files.content }).from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobListingId)).innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .innerJoin(files, and(eq(files.key, applications.resumeFileKey), eq(files.userId, applications.userId)))
    .where(and(where, eq(applications.userId, userId)))
  return file?.content
}

const eventJoin = and(eq(events.jobListingId, applications.jobListingId), eq(events.userId, applications.userId))

export async function employerHistory(a: Actor, id: string) {
  const where = scopeWhere(a, id, "employer")
  if (!where) return []
  return db.select({ event: events }).from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .innerJoin(events, eventJoin)
    .where(where).orderBy(desc(events.version))
}

// Project only candidate-visible fields. The page supplies the signed-in Clerk user ID.
export async function candidateUpdates(userId: string, jobId?: string) {
  return db.select({
    jobId: events.jobListingId, version: events.version, kind: events.kind,
    scheduledAt: events.scheduledAt, message: events.message, createdAt: events.createdAt,
  }).from(applications).innerJoin(events, eventJoin)
    .where(and(eq(applications.userId, userId), isNotNull(applications.introducedAt),
      jobId ? eq(applications.jobListingId, jobId) : undefined))
    .orderBy(desc(events.version))
}

export async function changeCandidate(a: Actor, id: string, change: Extract<Change, { candidateId: string }>) {
  const where = scopeWhere(a, id, "employer")
  if (!where || (change.action === "rate" ? !a.rate : !a.stage)) return false
  const key = and(eq(applications.jobListingId, id), eq(applications.userId, change.candidateId))
  return db.transaction(async tx => {
    const [row] = await tx.select({ stage: applications.stage }).from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
      .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
      .where(and(where, key)).for("update", { of: applications })
    if (!row) return false
    if (change.action === "rate") {
      await tx.update(applications).set({ rating: change.rating || null }).where(key)
      return true
    }
    if (row.stage === "hired" || row.stage === "denied") return false
    const [last] = await tx.select().from(events)
      .where(and(eq(events.jobListingId,id), eq(events.userId,change.candidateId)))
      .orderBy(desc(events.version)).limit(1)
    if ((last?.version ?? 0) !== change.version) return false
    const kind = change.action
    const appointment = last?.kind === "schedule" ? last.scheduledAt : null
    const scheduledAt = kind === "schedule" ? change.scheduledAt : null
    if (kind === "schedule" && (row.stage === "interviewed" || !scheduledAt || scheduledAt.getTime() <= Date.now())) return false
    if (kind === "cancel" && !appointment) return false
    if (kind === "interviewed" && (!appointment || appointment.getTime() > Date.now())) return false
    if (kind === "hired" && row.stage !== "interviewed") return false
    await tx.insert(events).values({
      jobListingId: id, userId: change.candidateId, version: change.version + 1,
      actorId: a.userId, kind, scheduledAt, message: change.message,
    })
    if (kind !== "schedule" && kind !== "cancel") {
      await tx.update(applications).set({ stage: kind, stageChangedBy: a.userId }).where(key)
    }
    return true
  })
}

export async function reviewQueue(a: Actor) {
  if (!a.verifier && !a.reviewer) return []
  return db.select({ job: jobs, employer: orgs.name }).from(jobs)
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .where(or(
      a.verifier ? and(isNotNull(jobs.reviewToken), ne(jobs.requestedBy, a.userId)) : undefined,
      a.reviewer ? eq(jobs.reviewerId, a.userId) : undefined,
    )).orderBy(desc(jobs.updatedAt))
}
