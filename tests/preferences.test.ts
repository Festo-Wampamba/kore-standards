import assert from "node:assert/strict"
import test from "node:test"
import { userNotificationSettingsSchema } from "../src/features/users/actions/schemas"
import { organizationUserSettingsSchema } from "../src/features/organizations/actions/schemas"
import { createResendSender } from "../src/features/alerts/sender"

test("preferences normalize Uganda keywords and discard client-supplied identity", () => {
  assert.deepEqual(userNotificationSettingsSchema.parse({
    userId: "another", newJobEmailNotifications: true, aiPrompt: " Entebbe , , Wakiso  ",
  }), { newJobEmailNotifications: true, aiPrompt: "Entebbe, Wakiso" })
  assert.equal(userNotificationSettingsSchema.safeParse({
    newJobEmailNotifications: true, aiPrompt: "a".repeat(501),
  }).success, false)
  assert.deepEqual(organizationUserSettingsSchema.parse({
    organizationId: "another", newApplicationEmailNotification: false, minimumRating: "",
  }), { newApplicationEmailNotification: false, minimumRating: null })
  for (const value of [0, 3.5, 6, "5"]) {
    assert.equal(organizationUserSettingsSchema.safeParse({
      minimumRating: value, newApplicationEmailNotification: true,
    }).success, false)
  }
})

test("the Resend adapter uses a stable delivery key and propagates provider failures without network access", async () => {
  const message = { idempotencyKey: "stable-test", to: "test@example.invalid", subject: "Digest", text: "QA" }
  let calls = 0
  const sender = createResendSender({
    enabled: true, fromEmail: "qa@example.invalid", appUrl: "https://example.invalid", apiKey: "test-only",
    fetchImpl: async (url, options) => {
      assert.equal(url, "https://api.resend.com/emails")
      assert.equal(new Headers(options?.headers).get("Idempotency-Key"), message.idempotencyKey)
      assert.deepEqual(JSON.parse(String(options?.body)).to, [message.to])
      return new Response(null, { status: ++calls === 1 ? 503 : 200 })
    },
  })
  await assert.rejects(sender.send(message), /503/)
  assert.equal(await sender.send(message), true)
  assert.equal(calls, 2)
})
