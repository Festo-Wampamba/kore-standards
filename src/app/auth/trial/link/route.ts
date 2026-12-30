import { saveFlow } from "@/services/identity/flowCookies"
import { reverificationErrorResponse } from "@clerk/nextjs/server"
import { NextRequest, NextResponse } from "next/server"
import { sameOrigin } from "@/features/operations/origin"
import { ensureUser } from "@/services/clerk/lib/ensureUser"
import { clerkProof } from "@/services/identity/clerkProof"
import { beginLink, unlink } from "@/services/identity/link"
import { beginLogin } from "@/services/identity/oidc"
import { linkingEnabled, staging, trialEnabled } from "@/services/identity/policy"

export async function POST(request: NextRequest) {
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const back = staging + "/auth/trial/security"
  const action = (await request.formData()).get("action")
  if (action === "check") {
    if (!await clerkProof(2)) return reverificationErrorResponse({ level: "multi_factor", afterMinutes: 2 })
    return NextResponse.json({ ready: true }, { headers: { "Cache-Control": "private, no-store" } })
  }
  const proof = await clerkProof(2)
  if (!proof) return NextResponse.redirect(back + "?notice=fresh", 303)
  if (action === "unlink") {
    await unlink(proof.userId)
    return NextResponse.redirect(back + "?notice=removed", 303)
  }
  if (!linkingEnabled() || action !== "link") return new Response(null, { status: 403 })
  if (!await ensureUser(proof.userId)) return NextResponse.redirect(back + "?notice=failed", 303)
  const { url, state, flow } = await beginLogin("link")
  await beginLink(proof, state)
  const response = NextResponse.redirect(url, 303)
  response.headers.set("Cache-Control", "private, no-store")
  saveFlow(request, response, state, flow, 300)
  return response
}
