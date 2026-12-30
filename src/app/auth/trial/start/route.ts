import { saveFlow } from "@/services/identity/flowCookies"
import { auth, getTrialSession } from "@/services/identity/session"
import { beginLogin } from "@/services/identity/oidc"
import { registrationEnabled, staging, trialEnabled } from "@/services/identity/policy"
import { connection, NextRequest, NextResponse } from "next/server"

export async function GET(request: NextRequest) {
  await connection()
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (await getTrialSession()) return NextResponse.redirect(staging + "/auth/trial/organizations")
  if ((await auth()).userId) return NextResponse.redirect(staging + "/sign-in?trial=switch")
  if (request.headers.get("sec-fetch-site") === "cross-site") return new Response(null, { status: 403 })
  try {
    const intent = new URL(request.url).searchParams.get("intent")
    const action = intent === "register" || intent === "recover" ? intent : "login"
    if (action !== "login" && !registrationEnabled()) return new Response(null, { status: 404 })
    const { url, state, flow } = await beginLogin(action)
    const response = NextResponse.redirect(url, 303)
    response.headers.set("Cache-Control", "private, no-store")
    saveFlow(request, response, state, flow, 600)
    return response
  } catch {
    return new Response("The staging identity service is unavailable. Return to /sign-in to use Clerk.", { status: 503 })
  }
}
