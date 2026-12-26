import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import { eq, inArray } from "drizzle-orm"
import { canProvision, hasSecondFactor, issuer, linkingEnabled, registrationEnabled, staging } from "../src/services/identity/policy"

test("voluntary linking does not open registration", t => {
  const env = { ...process.env }
  t.after(() => { process.env = env })
  Object.assign(process.env, { APP_URL: staging, KORE_ZITADEL_TRIAL: "true",
    KORE_ZITADEL_LINKING: "true", KORE_ZITADEL_REGISTRATION: "false" })
  assert.equal(linkingEnabled(), true)
  assert.equal(canProvision("new"), false)
  process.env.KORE_ZITADEL_REGISTRATION = "true"
  assert.equal(canProvision("new"), true)
  process.env.APP_URL = "https://korestandard.com"
  assert.equal(registrationEnabled(), false)
  assert.equal(linkingEnabled(), false)
  for (const value of ["mfa", undefined, ["pwd"], ["otp"], ["idp"]]) assert.equal(hasSecondFactor(value), false)
  for (const value of [["mfa"], ["pwd", "otp"]]) assert.equal(hasSecondFactor(value), true)
})

test("linking requires both accounts, MFA, fresh state and revokes sessions on unlink", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { IdentityLinkRequestTable: pending, UserTable: users } = await import("../src/drizzle/schema")
  const { beginLink, completeLink, unlink, isLinked } = await import("../src/services/identity/link")
  const { loginWithProfile, provision, readSession, userIdFor } = await import("../src/services/identity/store")
  const env = { ...process.env }
  Object.assign(process.env, { APP_URL: staging, KORE_ZITADEL_TRIAL: "true",
    KORE_ZITADEL_LINKING: "true", KORE_ZITADEL_REGISTRATION: "false" })
  const email = randomUUID() + "@example.invalid"
  const proof = { userId: "user_" + randomUUID(), sessionId: randomUUID(), email }
  const profile = { issuer, subject: randomUUID(), state: randomUUID(), email, name: "Other", mfa: true }
  const active = async (id: string) => id === proof.userId
  const nativeId = userIdFor(issuer, profile.subject)
  t.after(async () => {
    process.env = env
    await db.delete(pending).where(eq(pending.userId, proof.userId))
    await db.delete(users).where(inArray(users.id, [proof.userId, nativeId]))
    await db.$client.end()
  })
  await db.insert(users).values({ id: proof.userId, name: "Kampala Tester", email, imageUrl: "" })
  await assert.rejects(loginWithProfile(profile, active))
  assert.equal(await completeLink(proof, profile), false)
  await beginLink(proof, profile.state)
  assert.equal(await completeLink({ ...proof, sessionId: "wrong" }, profile), false)
  assert.equal(await completeLink(proof, { ...profile, email: "wrong@example.invalid" }), false)
  assert.equal(await completeLink(proof, { ...profile, mfa: false }), false)
  await db.update(pending).set({ expiresAt: new Date(0) }).where(eq(pending.userId, proof.userId))
  assert.equal(await completeLink(proof, profile), false)
  await beginLink(proof, profile.state)
  assert.equal(await completeLink(proof, profile), true)
  assert.equal(await completeLink(proof, profile), false)
  assert.equal(await isLinked(proof.userId), true)
  await assert.rejects(loginWithProfile(profile, async () => false))
  await assert.rejects(loginWithProfile({ ...profile, mfa: false }, active))
  const token = await loginWithProfile(profile, active)
  assert.equal((await readSession(token))?.name, "Kampala Tester")
  process.env.KORE_ZITADEL_LINKING = "false"
  assert.equal(await readSession(token), null)
  process.env.KORE_ZITADEL_LINKING = "true"
  await unlink(proof.userId)
  assert.equal(await readSession(token), null)
  assert.equal(await isLinked(proof.userId), false)
  await assert.rejects(provision(profile))
  const native = { ...profile, email: randomUUID() + "@example.invalid" }
  await provision(native)
  await provision({ ...native, name: "Gulu Tester" })
  assert.equal((await db.select().from(users).where(eq(users.id, nativeId)))[0].name, "Gulu Tester")
  await beginLink(proof, profile.state)
  assert.equal(await completeLink(proof, profile), false)
})
