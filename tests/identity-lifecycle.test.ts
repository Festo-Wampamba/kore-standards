import assert from "node:assert/strict"
import { createHmac, randomUUID } from "node:crypto"
import test from "node:test"
import { inArray } from "drizzle-orm"
import { verifyLifecycleEvent } from "../src/services/identity/events"
import { issuer, staging } from "../src/services/identity/policy"

test("ZITADEL verifies the signed bytes, event type, timestamp and affected account", () => {
  const now = Date.now()
  const key = randomUUID()
  const body = Buffer.from(JSON.stringify({
    aggregateID: "12345", aggregateType: "user", userID: "777",
    event_type: "user.locked", created_at: new Date(now).toISOString(),
  }))
  const sign = (data: Buffer) => {
    const timestamp = Math.floor(now / 1000)
    return "t=" + timestamp + ",v1=" + createHmac("sha256", key).update(timestamp + ".").update(data).digest("hex")
  }
  const header = sign(body)
  assert.equal(verifyLifecycleEvent(body, header, key)?.aggregateID, "12345")
  for (const value of [null, "", "v1=abc", header.slice(0, -1)]) {
    assert.equal(verifyLifecycleEvent(body, value, key), null)
  }
  assert.equal(verifyLifecycleEvent(Buffer.from(body + " "), header, key), null)
  assert.equal(verifyLifecycleEvent(body, header, randomUUID()), null)
  for (const delta of [-310000, 310000]) assert.equal(verifyLifecycleEvent(body, header, key, now + delta), null)
  const unsupported = Buffer.from(body.toString().replace("user.locked", "user.added"))
  assert.equal(verifyLifecycleEvent(unsupported, sign(unsupported), key), null)
})

test("revocation isolates subjects, preserves profiles and ends linked sessions", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const env = { ...process.env }
  Object.assign(process.env, { APP_URL: staging, KORE_ZITADEL_TRIAL: "true", KORE_ZITADEL_LINKING: "true" })
  const { db } = await import("../src/drizzle/db")
  const { UserTable, IdentityLinkTable } = await import("../src/drizzle/schema")
  const { applyLifecycleEvent, revokeTrialSessions } = await import("../src/services/identity/lifecycle")
  const { createSession, provision, readSession, loginWithProfile, userIdFor } = await import("../src/services/identity/store")
  const { isLinked } = await import("../src/services/identity/link")
  const profile = { issuer, subject: randomUUID(), name: "Kampala Trial", email: randomUUID() + "@example.invalid" }
  const native = await provision(profile)
  const clerk = "user_" + randomUUID()
  const linked = { ...profile, subject: randomUUID(), email: randomUUID() + "@example.invalid", mfa: true }
  const ids = [native, clerk]
  t.after(async () => {
    process.env = env
    await db.delete(UserTable).where(inArray(UserTable.id, ids))
    await db.$client.end()
  })
  await db.insert(UserTable).values({ id: clerk, email: linked.email, name: "Gulu Trial", imageUrl: "" })
  await db.insert(IdentityLinkTable).values({ userId: clerk, subjectKey: userIdFor(issuer, linked.subject) })
  const sessions = await Promise.all([createSession(native), createSession(native)])
  const other = await loginWithProfile(linked, async () => true)
  const event = { aggregateID: profile.subject, aggregateType: "user", event_type: "user.locked",
    created_at: new Date(Date.now() + 1000).toISOString() } as const
  await applyLifecycleEvent({ ...event, created_at: new Date(0).toISOString() })
  assert.ok(await readSession(sessions[0]))
  await applyLifecycleEvent(event)
  for (const token of sessions) assert.equal(await readSession(token), null)
  assert.ok(await readSession(other))
  await applyLifecycleEvent({ ...event, aggregateID: linked.subject, event_type: "user.deactivated" })
  assert.equal(await readSession(other), null)
  assert.ok(await isLinked(clerk))
  const active = await loginWithProfile(linked, async () => true)
  await applyLifecycleEvent({ ...event, aggregateID: linked.subject, event_type: "user.removed" })
  assert.equal(await readSession(active), null)
  assert.equal(await isLinked(clerk), false)
  const fresh = await createSession(native)
  await revokeTrialSessions(native)
  assert.equal(await readSession(fresh), null)
  assert.equal((await db.select().from(UserTable).where(inArray(UserTable.id, ids))).length, 2)
})

test("event endpoint stays closed outside staging and bounds untrusted input", async t => {
  const env = { ...process.env }
  t.after(() => { process.env = env })
  Object.assign(process.env, { APP_URL: "https://korestandard.com", KORE_ZITADEL_TRIAL: "true",
    KORE_ZITADEL_EVENT_SECRET: randomUUID() })
  const { POST } = await import("../src/app/api/identity/events/route")
  const send = (body: string) => POST(new Request(staging + "/api/identity/events", {
    method: "POST", body, headers: { "zitadel-signature": "invalid" },
  }))
  assert.equal((await send("{}")).status, 404)
  process.env.APP_URL = staging
  assert.equal((await send("{}")).status, 401)
  assert.equal((await send("x".repeat(65537))).status, 413)
  delete process.env.KORE_ZITADEL_EVENT_SECRET
  assert.equal((await send("{}")).status, 404)
})
