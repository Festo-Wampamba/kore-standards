import { z } from "zod"
import { NextRequest, NextResponse } from "next/server"
import { sameOrigin } from "@/features/operations/origin"
import { sessionCookie, staging, trialEnabled } from "@/services/identity/policy"
import {
  createInvitation,
  invitationRoles,
  revokeInvitation,
  revokeMembership,
  updateMembershipRole,
} from "@/services/identity/invitations"

const change = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("invite"),
    email: z.string().trim().min(1).max(320),
    role: z.enum(invitationRoles),
  }),
  z.object({
    action: z.literal("role"),
    userId: z.string().trim().min(1).max(200),
    role: z.enum(invitationRoles),
  }),
  z.object({
    action: z.literal("remove"),
    userId: z.string().trim().min(1).max(200),
  }),
  z.object({
    action: z.literal("revoke-invitation"),
    tokenHash: z.string().regex(/^[a-f0-9]{64}$/i),
  }),
])

const redirectTo = (suffix: string) => NextResponse.redirect(staging + "/auth/trial/invite" + suffix, 303)

function escapeHtml(value: string): string {
  return value.replace(/[&<>'"]/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;",
  })[character]!)
}

function sharePage(link: string, email: string, role: string, expiresAt: Date): Response {
  const safeLink = escapeHtml(link)
  const safeEmail = escapeHtml(email)
  const safeRole = escapeHtml(role)
  const safeExpiry = escapeHtml(expiresAt.toISOString())
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invitation link created · KORE Standards</title></head>
<body><main style="font:16px system-ui,sans-serif;max-width:42rem;margin:3rem auto;padding:0 1rem">
<p>KORE Standards · organization settings</p><h1>Invitation link created</h1>
<p>Share this one-use link with <strong>${safeEmail}</strong>. It grants the <strong>${safeRole}</strong> role and expires at ${safeExpiry}.</p>
<label for="invite-link">Copyable link</label><textarea id="invite-link" readonly rows="3" style="display:block;width:100%;margin:.5rem 0 1rem;padding:.6rem">${safeLink}</textarea>
<p>The link is shown only here because KORE does not send external email. Keep it private.</p>
<p><a href="/auth/trial/invite">Return to organization members</a></p>
</main></body></html>`, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

export async function POST(request: NextRequest) {
  if (!trialEnabled()) return new Response(null, { status: 404 })
  if (!sameOrigin(request)) return new Response(null, { status: 403 })
  const token = request.cookies.get(sessionCookie)?.value
  if (!token) return new Response(null, { status: 401 })
  if (!request.headers.get("content-type")?.startsWith("application/x-www-form-urlencoded") ||
    Number(request.headers.get("content-length")) > 8192) return new Response(null, { status: 400 })

  try {
    const data = change.parse(Object.fromEntries(await request.formData()))
    if (data.action === "invite") {
      const result = await createInvitation(token, data.email, data.role)
      return sharePage(result.link, result.email, result.role, result.expiresAt)
    }
    if (data.action === "role") {
      await updateMembershipRole(token, data.userId, data.role)
    } else if (data.action === "remove") {
      await revokeMembership(token, data.userId)
    } else {
      await revokeInvitation(token, data.tokenHash)
    }
    return redirectTo("?updated=1")
  } catch {
    // Keep membership and invitation state out of error messages.  The owner
    // can reload the page to see the current state after a concurrent change.
    return redirectTo("?error=1")
  }
}
