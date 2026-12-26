import { sameOrigin } from "@/features/operations/origin"
import { clientId, cookieOptions, flowCookie, issuer, sessionCookie, staging, trialEnabled } from "@/services/identity/policy"
import { destroySession } from "@/services/identity/store"
import { NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const token = request.cookies.get(sessionCookie)?.value
  if (token) await destroySession(token)
  const url = new URL("/oidc/v1/end_session", issuer)
  url.searchParams.set("client_id", clientId)
  url.searchParams.set("post_logout_redirect_uri", staging + "/sign-in")
  const response = NextResponse.redirect(token ? url : staging + "/sign-in", 303)
  for (const key of [sessionCookie, flowCookie]) response.cookies.set(key, "", { ...cookieOptions, maxAge: 0 })
  return response
}
