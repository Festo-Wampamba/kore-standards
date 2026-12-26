import { auth } from "@/services/identity/session"
import { finishLogin } from "@/services/identity/oidc"
import { cookieOptions, flowCookie, sessionCookie, staging, trialEnabled } from "@/services/identity/policy"
import { createSession, provision } from "@/services/identity/store"
import { connection, NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest) {
  await connection()
  if (!trialEnabled()) return new Response(null, { status: 404 })
  const flow = request.cookies.get(flowCookie)?.value
  const response = NextResponse.redirect(staging + "/sign-in?trial=failed", 303)
  response.headers.set("Cache-Control", "private, no-store")
  response.headers.set("Referrer-Policy", "no-referrer")
  response.cookies.set(flowCookie, "", { ...cookieOptions, maxAge: 0 })
  if (!flow || (await auth()).userId) return response
  try {
    const profile = await finishLogin(request.nextUrl.search, flow)
    if (!profile) return response
    const token = await createSession(await provision(profile))
    response.cookies.set(sessionCookie, token, { ...cookieOptions, maxAge: 3600 })
    response.headers.set("Location", staging + "/auth/trial/organizations")
  } catch (error) {
    // Neither the authorization URL nor a provider's error payload belongs in logs.
    console.warn("Staging OIDC login failed", error instanceof Error ? error.name : "Error")
  }
  return response
}
