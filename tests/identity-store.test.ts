import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import test from "node:test"
import { and, eq } from "drizzle-orm"

test("ZITADEL identity store provisions isolated users and rechecks organization membership", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const {
    IdentitySessionTable,
    OrganizationMembershipTable,
    OrganizationTable,
    UserNotificationSettingsTable,
    UserTable,
  } = await import("../src/drizzle/schema")
  const {
    createOrganization,
    createSession,
    destroySession,
    organizations,
    provision,
    readSession,
    switchOrganization,
  } = await import("../src/services/identity/store")

  const issuer = `https://issuer.invalid/${randomUUID()}`
  const subject = randomUUID()
  const email = `${randomUUID()}@example.invalid`
  const clerkEmail = `${randomUUID()}@example.invalid`
  const clerkId = `user_${randomUUID()}`
  const userId = await provision({ issuer, subject, email, name: "First Name" })
  let organizationId = ""
  let token: string | undefined

  t.after(async () => {
    if (token) await destroySession(token)
    if (organizationId) await db.delete(OrganizationTable).where(eq(OrganizationTable.id, organizationId))
    if (userId) await db.delete(UserTable).where(eq(UserTable.id, userId))
    await db.delete(UserTable).where(eq(UserTable.id, clerkId))
    await db.$client.end()
  })

  assert.equal(
    userId,
    `zitadel_${createHash("sha256").update(JSON.stringify([issuer, subject])).digest("hex")}`,
  )
  assert.equal(await provision({ issuer, subject, email, name: "Updated Name" }), userId)

  const [profile] = await db.select().from(UserTable).where(eq(UserTable.id, userId))
  assert.equal(profile.name, "Updated Name")
  const [defaults] = await db
    .select()
    .from(UserNotificationSettingsTable)
    .where(eq(UserNotificationSettingsTable.userId, userId))
  assert.equal(defaults.newJobEmailNotifications, false)

  await db.insert(UserTable).values({ id: clerkId, name: "Clerk", email: clerkEmail, imageUrl: "" })
  await assert.rejects(
    provision({ issuer, subject: randomUUID(), email: clerkEmail, name: "Must Not Link" }),
  )
  await db.delete(UserTable).where(eq(UserTable.id, clerkId))

  const sessionCreatedAt = Date.now()
  token = await createSession(userId)
  const tokenHash = createHash("sha256").update(token).digest("hex")
  assert.notEqual(token, tokenHash)
  const [storedSession] = await db
    .select()
    .from(IdentitySessionTable)
    .where(eq(IdentitySessionTable.tokenHash, tokenHash))
  assert.equal(storedSession.tokenHash, tokenHash)
  assert.ok(storedSession.expiresAt.getTime() >= sessionCreatedAt + 3_590_000)
  assert.ok(storedSession.expiresAt.getTime() <= sessionCreatedAt + 3_610_000)
  assert.deepEqual(await readSession(token), {
    userId,
    name: "Updated Name",
    orgId: null,
    orgName: null,
    role: null,
  })

  await createOrganization(token, "Example Employer")
  const active = await readSession(token)
  const activeOrgId = active?.orgId
  assert.ok(activeOrgId)
  organizationId = activeOrgId
  assert.deepEqual(active, {
    userId,
    name: "Updated Name",
    orgId: activeOrgId,
    orgName: "Example Employer",
    role: "owner",
  })
  assert.match(activeOrgId, /^zitadel_[0-9a-f-]+$/)

  const listed = await organizations(userId)
  assert.deepEqual(listed, [{ id: activeOrgId, name: "Example Employer", role: "owner" }])
  const [organization] = await db
    .select({ verifiedAt: OrganizationTable.verifiedAt })
    .from(OrganizationTable)
    .where(eq(OrganizationTable.id, activeOrgId))
  assert.equal(organization.verifiedAt, null)

  await switchOrganization(token, null)
  assert.equal((await readSession(token))?.orgId, null)
  await switchOrganization(token, activeOrgId)
  assert.equal((await readSession(token))?.orgId, activeOrgId)
  await db
    .delete(OrganizationMembershipTable)
    .where(and(
      eq(OrganizationMembershipTable.userId, userId),
      eq(OrganizationMembershipTable.organizationId, activeOrgId),
    ))
  assert.deepEqual(await readSession(token), {
    userId,
    name: "Updated Name",
    orgId: null,
    orgName: null,
    role: null,
  })
  await assert.rejects(switchOrganization(token, activeOrgId))
  const expired = await createSession(userId)
  await db.update(IdentitySessionTable).set({ expiresAt: new Date(0) })
    .where(eq(IdentitySessionTable.tokenHash, createHash("sha256").update(expired).digest("hex")))
  assert.equal(await readSession(expired), null)
  await assert.rejects(createOrganization(expired, "Expired employer"))
  await assert.rejects(switchOrganization(expired, null))
  await destroySession(token)
  assert.equal(await readSession(token), null)
  token = undefined
})
