import { createHmac, timingSafeEqual } from "node:crypto"
import { z } from "zod"

const event = z.object({
  aggregateType: z.literal("user"),
  aggregateID: z.string().regex(/^\d{1,30}$/),
  event_type: z.enum(["user.locked", "user.deactivated", "user.removed"]),
  created_at: z.iso.datetime({ offset: true }),
})

export type LifecycleEvent = z.infer<typeof event>

// ZITADEL Actions v2 signs the original request bytes, including whitespace.
export function verifyLifecycleEvent(raw: Uint8Array, header: string | null,
  secret: string | undefined, now = Date.now()): LifecycleEvent | null {
  if (!secret || !header || header.length > 512) return null
  const [time, ...signatures] = header.split(",").map(part => part.trim())
  if (!/^t=\d{10}$/.test(time)) return null
  const seconds = time.slice(2)
  if (Math.abs(Math.floor(now / 1000) - Number(seconds)) > 300) return null
  const expected = createHmac("sha256", secret).update(seconds + ".").update(raw).digest()
  if (!signatures.some(value => /^v1=[a-f0-9]{64}$/.test(value) &&
      timingSafeEqual(expected, Buffer.from(value.slice(3), "hex")))) return null
  try {
    const parsed = event.parse(JSON.parse(Buffer.from(raw).toString("utf8")))
    return Date.parse(parsed.created_at) <= now + 300_000 ? parsed : null
  } catch {
    return null
  }
}
