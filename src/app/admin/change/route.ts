import { NextResponse } from "next/server"
import { sameOrigin } from "@/features/operations/origin"
import { adminIdentity } from "@/features/admin/dashboard"
import { changeAdmin } from "@/features/admin/data"
import { independent } from "@/features/recruitment/access"
import { revalidateOrganizationCache } from "@/features/organizations/db/cache/organization"
import { staging } from "@/services/identity/policy"

export async function POST(request: Request) {
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const id = await adminIdentity()
  if (!id) return new Response(null, { status: 403 })
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
      Number(request.headers.get("content-length")) > 4096) return new Response(null, { status: 400 })
  const data = Object.fromEntries(await request.formData())
  const tab = data.action === "subscription" ? "subscriptions" : data.action === "verify-organization" ? "organizations" : "users"
  const back = staging + "/admin?tab=" + tab + "&"
  try {
    if (tab !== "users" && (typeof data.targetId !== "string" || !/^(org_|zitadel_)[\w-]+$/.test(data.targetId) ||
        !await independent(data.targetId, typeof id === "string" ? id : id.userId))) return new Response(null, { status: 403 })
    await changeAdmin(id, data)
  } catch {
    return NextResponse.redirect(back + "error=1", 303)
  }
  if (tab === "organizations") revalidateOrganizationCache(String(data.targetId))
  return NextResponse.redirect(back + "updated=1", 303)
}
