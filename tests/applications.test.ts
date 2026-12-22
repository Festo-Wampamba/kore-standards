import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { newJobListingApplicationSchema } from "../src/features/jobListingApplications/actions/schemas"

test("the application form accepts an optional letter and discards privileged fields", () => {
  assert.deepEqual(newJobListingApplicationSchema.parse({ coverLetter: " ", rating: 5, stage: "hired" }), { coverLetter: null })
  assert.equal(newJobListingApplicationSchema.safeParse({ coverLetter: 42 }).success, false)
})

test("applications require a published job and résumé, handle retries and clean up dependent records", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { insertJobListingApplication } = await import("../src/features/jobListingApplications/db/JobListingApplications")
  const { getResume, saveResume } = await import("../src/features/users/db/resumes")
  const { UserTable, JobListingTable, OrganizationTable, UserResumeTable, UserNotificationSettingsTable,
    OrganizationUserSettingsTable, JobListingApplicationTable, ResumeFileTable } = await import("../src/drizzle/schema")
  const userId = randomUUID()
  const organizationId = randomUUID()
  const jobListingId = randomUUID()
  const application = { userId, jobListingId, coverLetter: "Test" }
  const removeUser = () => db.delete(UserTable).where(eq(UserTable.id, userId))
  const removeOrg = () => db.delete(OrganizationTable).where(eq(OrganizationTable.id, organizationId))
  t.after(async () => {
    await removeUser()
    await removeOrg()
    await db.$client.end()
  })

  await db.insert(UserTable).values({ id: userId, name: "Test", email: userId + "@example.org", imageUrl: "" })
  await db.insert(OrganizationTable).values({ id: organizationId, name: "KORE test", verifiedAt: new Date() })
  await db.insert(OrganizationUserSettingsTable).values({ userId, organizationId })
  await db.insert(UserNotificationSettingsTable).values({ userId })
  await db.insert(JobListingTable).values({
    id: jobListingId, organizationId, title: "Developer", description: "Test vacancy", district: "Wakiso",
    city: "Entebbe", type: "full-time", experienceLevel: "junior", locationRequirement: "hybrid",
    status: "published", approvedAt: new Date(), postedAt: new Date(),
  })
  assert.equal(await insertJobListingApplication(application), "unavailable")
  await saveResume(userId, Buffer.from("v1"))
  assert.deepEqual(await getResume(userId), Buffer.from("v1"))
  assert.equal(await getResume(randomUUID()), undefined)
  const [v1File] = await db.select({ key: ResumeFileTable.key }).from(ResumeFileTable)
    .where(eq(ResumeFileTable.userId, userId))
  assert.ok(v1File)
  await db.update(UserResumeTable).set({ aiSummary: "stale summary" })
    .where(eq(UserResumeTable.userId, userId))
  await saveResume(userId, Buffer.from("v2"))
  assert.deepEqual(await getResume(userId), Buffer.from("v2"))
  assert.equal((await db.select().from(ResumeFileTable).where(eq(ResumeFileTable.key, v1File.key))).length, 0)
  const [v2Resume] = await db.select({ key: UserResumeTable.resumeFileKey, aiSummary: UserResumeTable.aiSummary })
    .from(UserResumeTable).where(eq(UserResumeTable.userId, userId))
  assert.ok(v2Resume?.key)
  assert.equal(v2Resume.aiSummary, null)
  const whereJob = eq(JobListingTable.id, jobListingId)
  await db.update(JobListingTable).set({ status: "delisted" }).where(whereJob)
  assert.equal(await insertJobListingApplication(application), "unavailable")
  await db.update(JobListingTable).set({ status: "published" }).where(whereJob)
  const results = await Promise.all([insertJobListingApplication(application), insertJobListingApplication(application)])
  assert.deepEqual(results.sort(), ["created", "duplicate"])
  const [snapshot] = await db.select({
    applicationKey: JobListingApplicationTable.resumeFileKey,
    resumeKey: ResumeFileTable.key,
    content: ResumeFileTable.content,
    ownerId: ResumeFileTable.userId,
  }).from(JobListingApplicationTable)
    .innerJoin(ResumeFileTable, eq(JobListingApplicationTable.resumeFileKey, ResumeFileTable.key))
    .where(and(eq(JobListingApplicationTable.jobListingId, jobListingId), eq(JobListingApplicationTable.userId, userId)))
  assert.equal(snapshot?.applicationKey, v2Resume.key)
  assert.equal(snapshot?.resumeKey, v2Resume.key)
  assert.deepEqual(snapshot?.content, Buffer.from("v2"))
  assert.equal(snapshot?.ownerId, userId)

  await db.update(UserResumeTable).set({ aiSummary: "stale again" })
    .where(eq(UserResumeTable.userId, userId))
  await saveResume(userId, Buffer.from("v3"))
  assert.deepEqual(await getResume(userId), Buffer.from("v3"))
  const [v3Resume] = await db.select({ key: UserResumeTable.resumeFileKey, aiSummary: UserResumeTable.aiSummary })
    .from(UserResumeTable).where(eq(UserResumeTable.userId, userId))
  assert.ok(v3Resume?.key)
  assert.notEqual(v3Resume.key, v2Resume.key)
  assert.equal(v3Resume.aiSummary, null)
  assert.equal((await db.select().from(ResumeFileTable).where(eq(ResumeFileTable.key, v2Resume.key))).length, 1)
  assert.equal((await db.select().from(ResumeFileTable).where(eq(ResumeFileTable.key, v3Resume.key))).length, 1)
  assert.equal(await insertJobListingApplication(application), "duplicate")
  const [retry] = await db.select({ resumeFileKey: JobListingApplicationTable.resumeFileKey })
    .from(JobListingApplicationTable)
    .where(and(eq(JobListingApplicationTable.jobListingId, jobListingId), eq(JobListingApplicationTable.userId, userId)))
  assert.equal(retry?.resumeFileKey, v2Resume.key)
  const { unusedResumes } = await import("../src/features/operations/retention")
  await db.update(ResumeFileTable).set({createdAt:new Date(0)}).where(eq(ResumeFileTable.userId,userId))
  await assert.rejects(unusedResumes(0,true))
  assert.equal(await unusedResumes(30),0)
  await removeOrg()
  assert.equal(await unusedResumes(30),1)
  assert.equal(await unusedResumes(30,true),1)
  assert.equal(await unusedResumes(30,true),0)
  assert.deepEqual(await getResume(userId),Buffer.from("v3"))
  for (const table of [OrganizationUserSettingsTable, JobListingApplicationTable]) {
    assert.equal((await db.select().from(table).where(eq(table.userId, userId))).length, 0)
  }
  assert.equal((await db.select().from(UserResumeTable).where(eq(UserResumeTable.userId, userId))).length, 1)
  await removeUser()
  for (const table of [UserResumeTable, ResumeFileTable, UserNotificationSettingsTable]) {
    assert.equal((await db.select().from(table).where(eq(table.userId, userId))).length, 0)
  }
})
