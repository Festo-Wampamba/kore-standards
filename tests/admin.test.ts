import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { staging } from "../src/services/identity/policy"

test("Uganda administration enforces appointments, independent verification and atomic audit history", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { UserTable, OrganizationTable, OrganizationMembershipTable, EmployerSubscriptionTable, AdminEventTable } =
    await import("../src/drizzle/schema")
  const { changeAdmin, readDashboard } = await import("../src/features/admin/data")
  const { suspended } = await import("../src/features/admin/access")
  const { createSession, readSession } = await import("../src/services/identity/store")
  const suffix = randomUUID().replaceAll("-", "")
  const admin = "user_" + suffix
  const user = "zitadel_" + suffix
  const org = "zitadel_team_" + suffix
  const reason = "Pilot records reviewed"
  Object.assign(process.env, { APP_URL: staging, KORE_ADMIN_IDS: admin })
  t.after(async () => {
    await db.delete(AdminEventTable).where(eq(AdminEventTable.actorId, admin))
    await db.delete(OrganizationTable).where(eq(OrganizationTable.id, org))
    await db.delete(UserTable).where(inArray(UserTable.id, [user, admin]))
  })
  await db.insert(UserTable).values([admin, user].map(id => ({ id, email: id + "@example.invalid", name: "Gulu Tester", imageUrl: "" })))
  await db.insert(OrganizationTable).values({ id: org, name: "Kampala employer" })
  await db.insert(EmployerSubscriptionTable).values({ organizationId: org, slug: "free_org", features: [] })
  const token = await createSession(user)
  const block = { action: "suspend-user", targetId: user, reason }
  assert.equal(await readDashboard(user), null)
  await assert.rejects(changeAdmin(user, block))
  await assert.rejects(changeAdmin(admin, { ...block, targetId: admin }))
  await assert.rejects(changeAdmin(admin, { ...block, reason: "" }))
  await changeAdmin(admin, block)
  assert.equal(await suspended(user), true)
  assert.equal(await readSession(token), null)
  await assert.rejects(createSession(user))
  await assert.rejects(changeAdmin(admin, block))
  await changeAdmin(admin, { ...block, action: "restore-user" })
  assert.equal(await suspended(user), false)
  assert.equal(await readSession(token), null)
  const verify = { action: "verify-organization", targetId: org, reason }
  const upgrade = { action: "subscription", targetId: org, revision: "1", plan: "enterprise", expiry: "2099-04-01T10:30", reason }
  await db.insert(OrganizationMembershipTable).values({ organizationId: org, userId: admin, role: "owner" })
  await assert.rejects(changeAdmin(admin, verify))
  await assert.rejects(changeAdmin(admin, upgrade))
  await db.delete(OrganizationMembershipTable).where(eq(OrganizationMembershipTable.organizationId, org))
  await changeAdmin(admin, verify)
  await assert.rejects(changeAdmin(admin, verify))
  await changeAdmin(admin, upgrade)
  await assert.rejects(changeAdmin(admin, upgrade))
  const result = await readDashboard(admin)
  assert.ok(result && result.stats.verified >= 1 && result.stats.users >= 2)
  const row = result.organizations.find(o => o.id === org)
  assert.equal(row?.verified, true)
  assert.equal(row?.subscription?.expiresAt?.toISOString(), "2099-04-01T07:30:00.000Z")
  assert.equal(row?.subscription?.slug, "enterprise")
  assert.equal(result.events.filter(e => e.actorId === admin && e.reason === reason).length, 4)
  process.env.APP_URL = "https://example.invalid"
  assert.equal(await readDashboard(admin), null)
  await assert.rejects(changeAdmin(admin, block))
})
