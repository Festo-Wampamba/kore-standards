import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { eq, inArray } from "drizzle-orm"
import { issuer, linkingEnabled, staging, trialEnabled } from "../src/services/identity/policy"

test("bounded identity migration and rollback preserve Clerk ownership", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)

  const env = { ...process.env }
  Object.assign(process.env, {
    APP_URL: staging,
    KORE_ZITADEL_TRIAL: "true",
    KORE_ZITADEL_LINKING: "true",
    KORE_ZITADEL_REGISTRATION: "false",
  })

  const { db } = await import("../src/drizzle/db")
  const {
    IdentityLinkTable,
    IdentitySessionTable,
    JobListingApplicationTable,
    JobListingTable,
    OrganizationMembershipTable,
    OrganizationTable,
    ResumeFileTable,
    UserResumeTable,
    UserTable,
  } = await import("../src/drizzle/schema")
  const { beginLink, completeLink, isLinked, unlink } = await import("../src/services/identity/link")
  const { insertJobListingApplication } = await import("../src/features/jobListingApplications/db/JobListingApplications")
  const { saveResume } = await import("../src/features/users/db/resumes")
  const { createSession, loginWithProfile, provision, readSession, userIdFor } = await import("../src/services/identity/store")

  const applicantId = `user_${randomUUID()}`
  const employerId = `user_${randomUUID()}`
  const organizationId = `org_${randomUUID()}`
  const jobListingId = randomUUID()
  const applicantEmail = `${randomUUID()}@example.invalid`
  const employerEmail = `${randomUUID()}@example.invalid`
  const linkedProfile = {
    issuer,
    subject: randomUUID(),
    state: randomUUID(),
    email: applicantEmail,
    name: "Kampala Applicant",
    mfa: true,
  }
  const otherProfile = {
    issuer,
    subject: randomUUID(),
    email: `${randomUUID()}@example.invalid`,
    name: "Gulu Applicant",
  }
  const linkedIdentityId = userIdFor(issuer, linkedProfile.subject)
  const otherIdentityId = userIdFor(issuer, otherProfile.subject)
  const clerkProof = {
    userId: applicantId,
    sessionId: `clerk-session-${randomUUID()}`,
    email: applicantEmail,
  }
  const cvBytes = Buffer.from(
    "%PDF-1.4\n% synthetic Uganda applicant CV\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n",
  )
  let linkedSessions: string[] = []

  const snapshot = async () => {
    const [applicant] = await db.select({
      id: UserTable.id,
      name: UserTable.name,
      email: UserTable.email,
      imageUrl: UserTable.imageUrl,
    }).from(UserTable).where(eq(UserTable.id, applicantId))
    const [employer] = await db.select({
      id: UserTable.id,
      name: UserTable.name,
      email: UserTable.email,
      imageUrl: UserTable.imageUrl,
    }).from(UserTable).where(eq(UserTable.id, employerId))
    const [organization] = await db.select({
      id: OrganizationTable.id,
      name: OrganizationTable.name,
      verifiedAt: OrganizationTable.verifiedAt,
    }).from(OrganizationTable).where(eq(OrganizationTable.id, organizationId))
    const [membership] = await db.select({
      userId: OrganizationMembershipTable.userId,
      organizationId: OrganizationMembershipTable.organizationId,
      role: OrganizationMembershipTable.role,
    }).from(OrganizationMembershipTable).where(eq(OrganizationMembershipTable.organizationId, organizationId))
    const [listing] = await db.select({
      id: JobListingTable.id,
      organizationId: JobListingTable.organizationId,
      title: JobListingTable.title,
      status: JobListingTable.status,
      approvedAt: JobListingTable.approvedAt,
    }).from(JobListingTable).where(eq(JobListingTable.id, jobListingId))
    const [application] = await db.select({
      jobListingId: JobListingApplicationTable.jobListingId,
      userId: JobListingApplicationTable.userId,
      coverLetter: JobListingApplicationTable.coverLetter,
      resumeFileKey: JobListingApplicationTable.resumeFileKey,
      stage: JobListingApplicationTable.stage,
    }).from(JobListingApplicationTable).where(eq(JobListingApplicationTable.jobListingId, jobListingId))
    const [resume] = await db.select({
      userId: UserResumeTable.userId,
      resumeFileKey: UserResumeTable.resumeFileKey,
      resumeFileUrl: UserResumeTable.resumeFileUrl,
      summaryState: UserResumeTable.summaryState,
    }).from(UserResumeTable).where(eq(UserResumeTable.userId, applicantId))
    const [file] = await db.select({
      key: ResumeFileTable.key,
      userId: ResumeFileTable.userId,
      content: ResumeFileTable.content,
    }).from(ResumeFileTable).where(eq(ResumeFileTable.userId, applicantId))
    return { applicant, employer, organization, membership, listing, application, resume, file }
  }

  t.after(async () => {
    await db.delete(OrganizationTable).where(eq(OrganizationTable.id, organizationId))
    await db.delete(UserTable).where(inArray(UserTable.id, [applicantId, employerId, linkedIdentityId, otherIdentityId]))
    process.env = env
    await db.$client.end()
  })

  await db.insert(UserTable).values([
    { id: applicantId, name: "Kampala Applicant", email: applicantEmail, imageUrl: "" },
    { id: employerId, name: "Uganda Employer", email: employerEmail, imageUrl: "" },
  ])
  await db.insert(OrganizationTable).values({
    id: organizationId,
    name: "Uganda Health Employer",
    verifiedAt: new Date(),
  })
  await db.insert(OrganizationMembershipTable).values({
    userId: employerId,
    organizationId,
    role: "owner",
  })
  await db.insert(JobListingTable).values({
    id: jobListingId,
    organizationId,
    title: "Community Health Engineer",
    description: "Build reliable health data services in Kampala.",
    district: "Kampala",
    city: "Kampala",
    type: "full-time",
    experienceLevel: "mid-level",
    locationRequirement: "hybrid",
    status: "published",
    approvedAt: new Date(),
    postedAt: new Date(),
  })

  const resumeFileKey = await saveResume(applicantId, cvBytes)
  assert.equal(await insertJobListingApplication({
    userId: applicantId,
    jobListingId,
    coverLetter: "I can support Kampala health teams.",
  }), "created")
  const beforeLink = await snapshot()
  assert.deepEqual(beforeLink.file?.content, cvBytes)
  assert.equal(beforeLink.file?.userId, applicantId)
  assert.equal(beforeLink.resume?.resumeFileKey, resumeFileKey)
  assert.deepEqual(beforeLink.application, {
    jobListingId,
    userId: applicantId,
    coverLetter: "I can support Kampala health teams.",
    resumeFileKey,
    stage: "applied",
  })
  assert.equal(beforeLink.membership?.userId, employerId)
  assert.equal(beforeLink.membership?.role, "owner")
  assert.equal(beforeLink.listing?.organizationId, organizationId)

  const otherIdentity = await provision(otherProfile)
  assert.equal(otherIdentity, otherIdentityId)
  const otherSession = await createSession(otherIdentity)
  assert.equal((await readSession(otherSession))?.userId, otherIdentityId)
  assert.notEqual(otherIdentityId, applicantId)
  assert.notEqual(otherIdentityId, linkedIdentityId)

  assert.equal(await isLinked(applicantId), false)
  await assert.rejects(loginWithProfile(linkedProfile, async () => true))
  await beginLink(clerkProof, linkedProfile.state)
  assert.equal(await completeLink(clerkProof, { ...linkedProfile, mfa: false }), false)
  assert.equal(await completeLink(clerkProof, linkedProfile), true)
  assert.equal(await isLinked(applicantId), true)
  assert.equal((await db.select().from(UserTable).where(eq(UserTable.id, linkedIdentityId))).length, 0)
  assert.deepEqual((await db.select({ userId: IdentityLinkTable.userId, subjectKey: IdentityLinkTable.subjectKey })
    .from(IdentityLinkTable).where(eq(IdentityLinkTable.userId, applicantId))), [{
      userId: applicantId,
      subjectKey: linkedIdentityId,
    }])

  const activeClerkAccount = async (id: string, email: string) => id === applicantId && email === applicantEmail
  linkedSessions = await Promise.all([
    loginWithProfile(linkedProfile, activeClerkAccount),
    loginWithProfile(linkedProfile, activeClerkAccount),
  ])
  for (const token of linkedSessions) {
    assert.deepEqual((await readSession(token))?.userId, applicantId)
  }

  process.env.KORE_ZITADEL_TRIAL = "false"
  assert.equal(trialEnabled(), false)
  assert.equal(linkingEnabled(), false)
  for (const token of linkedSessions) assert.equal(await readSession(token), null)

  await unlink(applicantId)
  assert.equal(await isLinked(applicantId), false)
  const remainingApplicantSessions = await db.select().from(IdentitySessionTable)
    .where(eq(IdentitySessionTable.userId, applicantId))
  assert.equal(remainingApplicantSessions.length, 0)

  process.env.KORE_ZITADEL_TRIAL = "true"
  assert.equal(trialEnabled(), true)
  assert.equal(await isLinked(applicantId), false)
  for (const token of linkedSessions) assert.equal(await readSession(token), null)
  await assert.rejects(loginWithProfile(linkedProfile, activeClerkAccount))
  assert.equal((await db.select().from(UserTable).where(eq(UserTable.id, linkedIdentityId))).length, 0)
  assert.equal((await db.select().from(IdentityLinkTable).where(eq(IdentityLinkTable.subjectKey, linkedIdentityId))).length, 0)
  assert.equal((await readSession(otherSession!))?.userId, otherIdentityId)
  assert.deepEqual(await snapshot(), beforeLink)
})
