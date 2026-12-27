import { zitadelAdmin } from "@/features/admin/identity"
import { hasAdminFactors } from "@/features/admin/mfa"
import { trialEnabled, sessionCookie } from "@/services/identity/policy"
import { activeAdmin, suspended } from "@/features/admin/access"
import { readSession } from "@/services/identity/store"
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'

const isPublicRoute = createRouteMatcher(["/api/identity/events", "/auth/trial/start", "/auth/trial/callback", "/auth/trial/logout", "/health/live", "/health/ready", "/lite", "/privacy", "/sign-in(.*)", "/", "/api/inngest", "/job-listings(.*)"])

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    const token = req.cookies.get(sessionCookie)?.value
    const admin = req.nextUrl.pathname === "/admin" || req.nextUrl.pathname.startsWith("/admin/")
    const blocked = () => new Response(null, { status: 403, headers: { "Cache-Control": "private, no-store" } })
    if (token && trialEnabled() && await readSession(token, true)) {
      return admin && !await zitadelAdmin(token) ? blocked() : undefined
    }
    // A Clerk session alone cannot authorize mutations on a trial team.
    if (req.method === "POST" && (req.nextUrl.pathname === "/auth/trial/switch" ||
      req.nextUrl.pathname.startsWith("/auth/trial/invite/"))) {
      return new Response(null, { status: 401 })
    }
    const { userId, factorVerificationAge } = await auth.protect()
    if (admin) return userId && hasAdminFactors(factorVerificationAge) && await activeAdmin(userId) ? undefined : blocked()
    if (userId && await suspended(userId)) {
      return new Response("KORE access is suspended. Contact the pilot administrator.", {
        status: 403, headers: { "Cache-Control": "private, no-store" },
      })
    }
  }
})

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // Always run for API routes
    '/(api|trpc)(.*)',
  ],
}