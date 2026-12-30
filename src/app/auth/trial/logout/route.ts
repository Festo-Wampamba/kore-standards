import { clearFlows } from "@/services/identity/flowCookies"
import { sameOrigin } from "@/features/operations/origin"
import { clientId, cookieOptions, issuer, sessionCookie, staging, trialEnabled } from "@/services/identity/policy"
import { revokeTrialSessions } from "@/services/identity/lifecycle"
import { destroySession, readSession } from "@/services/identity/store"
import { NextRequest, NextResponse } from "next/server"

export async function POST(request: NextRequest) {
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const token = request.cookies.get(sessionCookie)?.value
  const current = token && request.nextUrl.searchParams.get("all") === "1" && await readSession(token)
  if (current) await revokeTrialSessions(current.userId)
  else if (token) await destroySession(token)
  const url = new URL("/oidc/v1/end_session", issuer)
  url.searchParams.set("client_id", clientId)
  url.searchParams.set("post_logout_redirect_uri", staging + "/sign-in")
  const response = NextResponse.redirect(token ? url : staging + "/sign-in", 303)
  clearFlows(request, response)
  response.cookies.set(sessionCookie, "", { ...cookieOptions, maxAge: 0 })
  return response
}
