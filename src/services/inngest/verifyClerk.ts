import { Webhook } from "svix"
import { z } from "zod"

export const signedEnvelope = z.object({
  raw: z.string(),
  headers: z.record(z.string(), z.string()),
})

const deleted = z.object({ id: z.string().min(1) })
const profile = deleted.extend({
  created_at: z.number(),
  updated_at: z.number(),
  image_url: z.string(),
})
const user = profile.extend({
  banned: z.boolean().optional(),
  locked: z.boolean().optional(),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  primary_email_address_id: z.string().nullable(),
  email_addresses: z.array(z.object({ id: z.string(), email_address: z.string(), verification: z.object({ status: z.string() }).nullish() })),
})
const organization = profile.extend({ name: z.string() })

const payloads = {
  "user.created": user,
  "user.updated": user,
  "user.deleted": deleted,
  "organization.created": organization,
  "organization.updated": organization,
  "organization.deleted": deleted,
}

export function verifyClerk<T extends keyof typeof payloads>(
  envelope: z.infer<typeof signedEnvelope>,
  expected: T,
  secret: string,
): z.infer<(typeof payloads)[T]> {
  const { raw, headers } = signedEnvelope.parse(envelope)
  new Webhook(secret).verify(raw, headers)
  // Svix verifies bytes. Never trust a second, unsigned copy of the event data.
  const event = z.object({ type: z.literal(expected), data: z.unknown() }).parse(JSON.parse(raw))
  return payloads[expected].parse(event.data) as z.infer<(typeof payloads)[T]>
}
