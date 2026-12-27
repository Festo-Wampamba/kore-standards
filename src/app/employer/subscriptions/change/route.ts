import { NextResponse } from "next/server"
import { sameOrigin } from "@/features/operations/origin"
import { getSubscriptionDetails } from "@/services/identity/dashboard"
import { staging } from "@/services/identity/policy"
import { updateSubscription } from "@/services/identity/updateSubscription"

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const details = await getSubscriptionDetails()
  if (!details?.canManage) return new Response(null, { status: 403 })
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
      Number(request.headers.get("content-length")) > 2048) return new Response(null, { status: 400 })
  const back = staging + "/employer/subscriptions?"
  try {
    const data = await request.formData()
    const expiry = data.get("expiry")
    const expiresAt = expiry ? new Date(String(expiry) + ":00+03:00").toISOString() : null
    await updateSubscription(details.userId, details.orgId, {
      organizationId: data.get("organizationId"), revision: Number(data.get("revision")), plan: data.get("plan"), expiresAt,
    })
    return NextResponse.redirect(back + "updated=1", 303)
  } catch {
    return NextResponse.redirect(back + "error=1", 303)
  }
}
