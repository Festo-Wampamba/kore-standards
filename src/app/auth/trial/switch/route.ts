import { NextRequest, NextResponse } from "next/server"
import { sameOrigin } from "@/features/operations/origin"
import { sessionCookie, staging, trialEnabled } from "@/services/identity/policy"
import { createOrganization, switchOrganization } from "@/services/identity/store"
import { z } from "zod"

const change = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), name: z.string().trim().min(2).max(100).regex(/^[^\p{Cc}\p{Cf}]+$/u) }),
  z.object({ action: z.literal("switch"), organization: z.string().min(1).max(150) }),
  z.object({ action: z.literal("personal") }),
])

export async function POST(request: NextRequest) {
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const token = request.cookies.get(sessionCookie)?.value
  if (!token) return new Response(null, { status: 401 })
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
    Number(request.headers.get("content-length")) > 4096) return new Response(null, { status: 400 })
  try {
    const data = change.parse(Object.fromEntries(await request.formData()))
    if (data.action === "create") await createOrganization(token, data.name)
    else await switchOrganization(token, data.action === "personal" ? null : data.organization)
    return NextResponse.redirect(staging + (data.action === "personal" ? "/" : "/employer"), 303)
  } catch {
    return NextResponse.redirect(staging + "/auth/trial/organizations?error=1", 303)
  }
}
