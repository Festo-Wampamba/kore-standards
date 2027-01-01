import assert from "node:assert/strict"
import test from "node:test"
import { randomUUID } from "node:crypto"
import { inArray } from "drizzle-orm"
import type { Actor } from "../src/features/recruitment/access"

const day = 24 * 60 * 60 * 1000

test("Phase 8.6 analytics scopes the introduced cohort and counts each application once", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)

  const [{ db }, schema, { loadAnalytics }] = await Promise.all([
    import("../src/drizzle/db"),
    import("../src/drizzle/schema"),
    import("../src/features/recruitment/analytics"),
  ])
  const {
    HiringEventTable: events,
    JobListingApplicationTable: applications,
    JobListingTable: jobs,
    OrganizationTable: organizations,
    UserTable: users,
  } = schema

  const [organizationId, outsideOrganizationId, unverifiedOrganizationId] = [
    randomUUID(), randomUUID(), randomUUID(),
  ]
  const [jobA, jobB, draftJob, outsideJob, unverifiedJob] = [
    randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID(),
  ]
  const [actorId, hiredId, openId, declinedId, jobBOpenId, oldId, outsideId, unverifiedId, draftId] =
    Array.from({ length: 9 }, () => randomUUID())
  const allOrganizations = [organizationId, outsideOrganizationId, unverifiedOrganizationId]
  const allUsers = [actorId, hiredId, openId, declinedId, jobBOpenId, oldId, outsideId, unverifiedId, draftId]
  const now = new Date()
  const applicationAt = new Date(now.getTime() - 10 * day)
  const hiredAt = new Date(applicationAt.getTime() + 8 * day)

  const actor: Actor = {
    userId: actorId,
    orgId: organizationId,
    request: false,
    stage: true,
    rate: false,
    reviewer: false,
    verifier: false,
  }

  t.after(async () => {
    await db.delete(organizations).where(inArray(organizations.id, allOrganizations))
    await db.delete(users).where(inArray(users.id, allUsers))
    await db.$client.end()
  })

  await db.insert(organizations).values([
    { id: organizationId, name: "Analytics test employer", verifiedAt: now },
    { id: outsideOrganizationId, name: "Analytics outside employer", verifiedAt: now },
    { id: unverifiedOrganizationId, name: "Analytics unverified employer", verifiedAt: null },
  ])
  await db.insert(users).values(allUsers.map(id => ({
    id,
    name: "Synthetic analytics user",
    email: `${id}@example.org`,
    imageUrl: "",
  })))

  const vacancy = (id: string, organizationId: string, title: string, status: "draft" | "published" = "published") => ({
    id,
    organizationId,
    title,
    description: "Synthetic vacancy for analytics isolation.",
    type: "full-time" as const,
    experienceLevel: "mid-level" as const,
    locationRequirement: "hybrid" as const,
    status,
    approvedAt: now,
  })
  await db.insert(jobs).values([
    vacancy(jobA, organizationId, "Analytics Engineer"),
    vacancy(jobB, organizationId, "Analytics Coordinator"),
    vacancy(draftJob, organizationId, "Draft should be hidden", "draft"),
    vacancy(outsideJob, outsideOrganizationId, "Outside should be hidden"),
    vacancy(unverifiedJob, unverifiedOrganizationId, "Unverified should be hidden"),
  ])

  await db.insert(applications).values([
    { jobListingId: jobA, userId: hiredId, stage: "hired", createdAt: applicationAt, introducedAt: new Date(now.getTime() - 9 * day) },
    { jobListingId: jobA, userId: openId, stage: "interested", createdAt: new Date(now.getTime() - 4 * day), introducedAt: new Date(now.getTime() - 3 * day) },
    { jobListingId: jobA, userId: declinedId, stage: "denied", createdAt: new Date(now.getTime() - 5 * day), introducedAt: new Date(now.getTime() - 4 * day) },
    { jobListingId: jobB, userId: jobBOpenId, stage: "applied", createdAt: new Date(now.getTime() - 2 * day), introducedAt: new Date(now.getTime() - day) },
    { jobListingId: jobA, userId: oldId, stage: "hired", createdAt: new Date(now.getTime() - 40 * day), introducedAt: new Date(now.getTime() - 31 * day) },
    { jobListingId: jobA, userId: actorId, stage: "hired", createdAt: new Date(now.getTime() - 3 * day), introducedAt: new Date(now.getTime() - 2 * day) },
    { jobListingId: draftJob, userId: draftId, stage: "hired", createdAt: new Date(now.getTime() - 2 * day), introducedAt: new Date(now.getTime() - day) },
    { jobListingId: outsideJob, userId: outsideId, stage: "hired", createdAt: new Date(now.getTime() - 2 * day), introducedAt: new Date(now.getTime() - day) },
    { jobListingId: unverifiedJob, userId: unverifiedId, stage: "hired", createdAt: new Date(now.getTime() - 2 * day), introducedAt: new Date(now.getTime() - day) },
  ])

  const event = (jobListingId: string, userId: string, version: number, kind: "schedule" | "candidate_confirmed" | "interviewed" | "hired" | "denied", createdAt: Date) => ({
    jobListingId,
    userId,
    version,
    actorId,
    kind,
    message: "Synthetic analytics event.",
    createdAt,
    scheduledAt: kind === "schedule" || kind === "candidate_confirmed"
      ? new Date(now.getTime() + day)
      : null,
  })
  await db.insert(events).values([
    // Multiple schedule events must still count one application once.
    event(jobA, hiredId, 1, "schedule", new Date(applicationAt.getTime() + day)),
    event(jobA, hiredId, 2, "schedule", new Date(applicationAt.getTime() + 2 * day)),
    event(jobA, hiredId, 3, "candidate_confirmed", new Date(applicationAt.getTime() + 3 * day)),
    event(jobA, hiredId, 4, "interviewed", new Date(applicationAt.getTime() + 6 * day)),
    event(jobA, hiredId, 5, "hired", hiredAt),
    event(jobA, openId, 1, "schedule", new Date(now.getTime() - 2 * day)),
    event(jobA, openId, 2, "schedule", new Date(now.getTime() - day)),
    event(jobA, openId, 3, "candidate_confirmed", new Date(now.getTime() - day)),
    event(jobA, declinedId, 1, "schedule", new Date(now.getTime() - 3 * day)),
    event(jobA, declinedId, 2, "denied", new Date(now.getTime() - 2 * day)),
    event(jobA, oldId, 1, "hired", new Date(now.getTime() - 20 * day)),
    event(jobA, actorId, 1, "hired", new Date(now.getTime() - day)),
    event(draftJob, draftId, 1, "hired", new Date(now.getTime() - day)),
    event(outsideJob, outsideId, 1, "hired", new Date(now.getTime() - day)),
    event(unverifiedJob, unverifiedId, 1, "hired", new Date(now.getTime() - day)),
  ])

  const result = await loadAnalytics(actor, 30)
  assert.ok(result)
  assert.deepEqual(result.vacancies.map(row => row.jobId).sort(), [jobB, jobA].sort())
  const byJob = new Map(result.vacancies.map(row => [row.jobId, row]))
  assert.deepEqual(byJob.get(jobA), {
    jobId: jobA,
    title: "Analytics Engineer",
    introduced: 3,
    scheduled: 3,
    confirmed: 2,
    interviewed: 1,
    hired: 1,
    declined: 1,
    open: 1,
    medianDays: 8,
  })
  assert.deepEqual(byJob.get(jobB), {
    jobId: jobB,
    title: "Analytics Coordinator",
    introduced: 1,
    scheduled: 0,
    confirmed: 0,
    interviewed: 0,
    hired: 0,
    declined: 0,
    open: 1,
    medianDays: null,
  })
  assert.deepEqual(result.totals, {
    introduced: 4,
    scheduled: 3,
    confirmed: 2,
    interviewed: 1,
    hired: 1,
    declined: 1,
    open: 2,
    medianDays: 8,
  })
  assert.doesNotMatch(JSON.stringify(result), /Synthetic analytics user|@example\.org|Synthetic analytics event/)

  assert.deepEqual(await loadAnalytics({ ...actor, stage: false, rate: false }, 30), null)
  assert.deepEqual(await loadAnalytics({ ...actor, stage: false, rate: true }, 30), result)

  const allTime = await loadAnalytics(actor, null)
  assert.ok(allTime)
  assert.equal(allTime.totals.introduced, 5)
  assert.equal(allTime.totals.hired, 2)
  assert.equal(allTime.totals.open, 2)
})
