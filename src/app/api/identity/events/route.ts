import { verifyLifecycleEvent } from "@/services/identity/events"
import { trialEnabled } from "@/services/identity/policy"

export async function POST(request: Request) {
  const secret = process.env.KORE_ZITADEL_EVENT_SECRET
  if (!trialEnabled() || !secret) return new Response(null, { status: 404 })
  const header = request.headers.get("zitadel-signature")
  if (!header || !request.body) return new Response(null, { status: 401 })
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 65536) {
      await reader.cancel()
      return new Response(null, { status: 413 })
    }
    chunks.push(value)
  }
  const event = verifyLifecycleEvent(Buffer.concat(chunks), header, secret)
  if (!event) return new Response(null, { status: 401 })
  const { applyLifecycleEvent } = await import("@/services/identity/lifecycle")
  await applyLifecycleEvent(event)
  return new Response(null, { status: 204 })
}
