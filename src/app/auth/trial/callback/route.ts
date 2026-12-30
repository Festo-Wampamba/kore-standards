import { consumeFlow, clearFlows } from "@/services/identity/flowCookies"
import { zitadelAdmin } from "@/features/admin/identity"
import { auth, getTrialSession } from "@/services/identity/session"
import { finishLogin } from "@/services/identity/oidc"
import { cookieOptions, sessionCookie, staging, linkingEnabled, trialEnabled } from "@/services/identity/policy"
import { activeClerkAccount, clerkProof } from "@/services/identity/clerkProof"
import { completeLink } from "@/services/identity/link"
import { loginWithProfile } from "@/services/identity/store"
import { connection, NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest) {
  await connection()
  if (!trialEnabled()) return new Response(null, { status: 404 })
  const response = NextResponse.redirect(staging + "/sign-in?trial=failed", 303)
  response.headers.set("Cache-Control", "private, no-store")
  response.headers.set("Referrer-Policy", "no-referrer")
  const flow = consumeFlow(request, response)
  if (!flow || await getTrialSession()) return response
  const signedIn = (await auth()).userId
  const security = staging + "/auth/trial/security"
  if (signedIn) response.headers.set("Location", security + "?notice=failed")
  try {
    const profile = await finishLogin(request.nextUrl.search, flow)
    if (!profile || profile.link !== Boolean(signedIn)) return response
    if (signedIn) {
      const proof = linkingEnabled() && await clerkProof()
      if (proof && await completeLink(proof, profile)) response.headers.set("Location", security + "?notice=linked")
      return response
    }
    const token = await loginWithProfile(profile, activeClerkAccount)
    clearFlows(request, response)
    response.cookies.set(sessionCookie, token, { ...cookieOptions, maxAge: 3600 })
    response.headers.set("Location", staging + (await zitadelAdmin(token) ? "/admin" : "/auth/trial/organizations"))
  } catch (error) {
    // Neither the authorization URL nor a provider's error payload belongs in logs.
    console.warn("Staging OIDC login failed", error instanceof Error ? error.name : "Error")
  }
  return response
}
