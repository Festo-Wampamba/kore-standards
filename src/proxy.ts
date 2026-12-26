import { trialEnabled, sessionCookie } from "@/services/identity/policy"
import { readSession } from "@/services/identity/store"
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server'

const isPublicRoute = createRouteMatcher(["/auth/trial/start", "/auth/trial/callback", "/auth/trial/logout", "/health/live", "/health/ready", "/lite", "/privacy", "/sign-in(.*)", "/", "/api/inngest", "/job-listings(.*)"])

export default clerkMiddleware(async (auth, req) => {
  if (!isPublicRoute(req)) {
    const token = req.cookies.get(sessionCookie)?.value
    if (token && trialEnabled() && await readSession(token)) return
    await auth.protect()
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