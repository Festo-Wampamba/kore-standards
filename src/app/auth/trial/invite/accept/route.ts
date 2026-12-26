import { createHash } from "node:crypto"
import { z } from "zod"
import { NextRequest, NextResponse } from "next/server"
import { sameOrigin } from "@/features/operations/origin"
import { acceptInvitation } from "@/services/identity/invitations"
import { sessionCookie, staging, trialEnabled } from "@/services/identity/policy"

const input = z.object({ digest: z.string().length(64), token: z.string().regex(/^[a-zA-Z0-9_-]{43}$/) })

export async function POST(request: NextRequest) {
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const sessionToken = request.cookies.get(sessionCookie)?.value
  if (!sessionToken) return new Response(null, { status: 401 })
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
    Number(request.headers.get("content-length")) > 2048) return new Response(null, { status: 400 })

  const parsed = input.safeParse(Object.fromEntries(await request.formData()))
  if (!parsed.success || createHash("sha256").update(parsed.data.token).digest("hex") !== parsed.data.digest) return new Response(null, { status: 400 })
  try {
    await acceptInvitation(sessionToken, parsed.data.token)
    return NextResponse.redirect(staging + "/auth/trial/organizations?invited=1", 303)
  } catch {
    // Keep the bearer token out of the POST path and logs. The invitee can
    // refresh their original link if a concurrent membership change occurred.
    return new Response("This invitation could not be accepted. Return to the invitation link and try again.", {
      status: 409,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "private, no-store",
        "Referrer-Policy": "no-referrer",
      },
    })
  }
}
