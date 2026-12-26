import test from "node:test"
import assert from "node:assert/strict"
import { randomBytes } from "node:crypto"
import { Webhook } from "svix"
import { verifyClerk } from "../src/services/inngest/verifyClerk"

test("Clerk sync consumes only signed records of the expected event type", () => {
  const secret = "whsec_" + randomBytes(32).toString("base64")
  const now = new Date()
  const raw = JSON.stringify({ type: "organization.deleted", data: { id: "org_signed" } })
  const headers = {
    "svix-id": "msg_test",
    "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign("msg_test", now, raw),
  }
  const input = { raw, headers, data: { id: "org_other" } }
  assert.deepEqual(verifyClerk(input, "organization.deleted", secret), { id: "org_signed" })
  assert.throws(() => verifyClerk(input, "user.deleted", secret))
  assert.throws(() => verifyClerk({ ...input, raw: raw + " " }, "organization.deleted", secret))
})

test("Clerk update preserves the signed lock and primary email verification state", () => {
  const secret = "whsec_" + randomBytes(32).toString("base64")
  const now = new Date()
  const data = {
    id: "user_pilot", created_at: 1, updated_at: 2, image_url: "",
    locked: true, banned: false, primary_email_address_id: "mail",
    email_addresses: [{ id: "mail", email_address: "pilot@example.invalid", verification: { status: "verified" } }],
  }
  const raw = JSON.stringify({ type: "user.updated", data })
  const headers = {
    "svix-id": "msg_update",
    "svix-timestamp": String(Math.floor(now.getTime() / 1000)),
    "svix-signature": new Webhook(secret).sign("msg_update", now, raw),
  }
  assert.deepEqual(verifyClerk({ raw, headers }, "user.updated", secret), data)
})
