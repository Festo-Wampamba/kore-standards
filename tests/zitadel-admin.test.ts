import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { eq, inArray } from "drizzle-orm"
import { issuer, staging } from "../src/services/identity/policy"

test("ZITADEL administrator access is bound to the exact verified subject, MFA session and live appointment", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  Object.assign(process.env, { APP_URL: staging, KORE_ZITADEL_TRIAL: "true", KORE_ZITADEL_LINKING: "true",
    KORE_ZITADEL_REGISTRATION: "false", KORE_ADMIN_IDS: "" })
  const { db } = await import("../src/drizzle/db")
  const { ZitadelAdminTable: admins, UserTable: users, AdminEventTable: events, IdentityLinkTable: links } = await import("../src/drizzle/schema")
  const { userIdFor, loginWithProfile, createSession, destroySession } = await import("../src/services/identity/store")
  const { readDashboard, changeAdmin } = await import("../src/features/admin/data")
  const { zitadelAdmin } = await import("../src/features/admin/identity")
  const suffix = randomUUID().replaceAll("-", "")
  const profile = { issuer, subject: suffix, name: "Kampala Operator", email: suffix + "@example.invalid", mfa: true }
  const userId = userIdFor(issuer, profile.subject)
  const targetId = "user_" + suffix
  const active = async () => true
  t.after(async () => {
    await db.delete(events).where(inArray(events.actorId, [userId,targetId]))
    await db.delete(admins).where(eq(admins.subjectKey, userId))
    await db.delete(users).where(inArray(users.id, [userId,targetId]))
  })
  await db.insert(admins).values({ subjectKey: userId, email: profile.email })
  await db.insert(users).values({ id: targetId, email: "other" + profile.email, name: "Gulu User", imageUrl: "" })
  await assert.rejects(loginWithProfile({ ...profile, subject: "different" }, active))
  await assert.rejects(loginWithProfile({ ...profile, issuer: staging }, active))
  await assert.rejects(loginWithProfile({ ...profile, email: "other" + profile.email }, active))
  await assert.rejects(loginWithProfile({ ...profile, mfa: false }, active))
  const token = await loginWithProfile(profile, async () => { throw new Error("Native login must not need Clerk") })
  const principal = { token, userId }
  const action = { action: "suspend-user", targetId, reason: "Test access in Uganda" }
  assert.equal(await zitadelAdmin(token), userId)
  assert.ok(await readDashboard(principal))
  assert.equal(await readDashboard(userId), null)
  assert.equal(await readDashboard({ token, userId: targetId }), null)
  const ordinary = await createSession(userId)
  assert.equal(await zitadelAdmin(ordinary), null)
  await assert.rejects(changeAdmin({ token: ordinary, userId }, action))
  await assert.rejects(changeAdmin(principal, { ...action, targetId: userId }))
  await changeAdmin(principal, action)
  await changeAdmin(principal, { ...action, action: "restore-user" })
  await db.update(users).set({ suspendedAt: new Date() }).where(eq(users.id, userId))
  assert.equal(await zitadelAdmin(token), null)
  await db.update(users).set({ suspendedAt: null }).where(eq(users.id, userId))
  await db.delete(admins).where(eq(admins.subjectKey, userId))
  assert.equal(await readDashboard(principal), null)
  await assert.rejects(changeAdmin(principal, action))
  await db.insert(admins).values({ subjectKey: userId, email: profile.email })
  assert.equal(await zitadelAdmin(token), null)
  await destroySession(token)
  await db.delete(users).where(eq(users.id, userId))
  await db.update(users).set({ email: profile.email }).where(eq(users.id, targetId))
  await assert.rejects(loginWithProfile(profile, active))
  await db.insert(links).values({ subjectKey: userId, userId: targetId })
  const linked = await loginWithProfile(profile, active)
  assert.equal(await zitadelAdmin(linked), targetId)
  assert.equal(await readDashboard(targetId), null)
  await db.delete(links).where(eq(links.userId, targetId))
  assert.equal(await zitadelAdmin(linked), null)
})
