import { auth as clerkAuth } from "@clerk/nextjs/server"
import { cookies } from "next/headers"
import { connection } from "next/server"
import { cache } from "react"
import { sessionCookie, trialEnabled, trialHas } from "./policy"
import { suspended } from "@/features/admin/access"
import { clerkGrant } from "./localPlan"
import { readSession } from "./store"

export { trialEnabled } from "./policy"

export const getTrialSession = cache(async () => {
  const token = (await cookies()).get(sessionCookie)?.value
  if (!token || !trialEnabled()) return null
  await connection()
  return readSession(token)
})

// Resolve a single identity for user data, organization and entitlements.
// Do not inherit a Clerk permission or plan while a trial session is active.
export const auth = cache(async () => {
  const trial = await getTrialSession()
  if (!trial) {
    const clerk = await clerkAuth()
    if (clerk.userId && await suspended(clerk.userId)) return { userId: null, orgId: null, has: () => false }
    const grant = clerk.orgId && await clerkGrant()
    if (!grant) return clerk
    if (grant.denied) return { userId: clerk.userId, orgId: null, has: () => false }
    return {
      userId: clerk.userId, orgId: clerk.orgId,
      has: (check: { permission?: string; feature?: string }) => {
        if (check.permission) return grant.permissions.includes(check.permission)
        return !!check.feature && grant.features.includes(check.feature)
      },
    }
  }
  return {
    userId: trial.userId,
    orgId: trial.orgId,
    has: (check: { permission?: string; feature?: string }) => {
      if (trial.orgId?.startsWith("org_")) {
        if (check.permission) return trial.permissions?.includes(check.permission) === true
        return !!check.feature && trial.features?.includes(check.feature) === true
      }
      return trialHas(trial.orgId ? trial.role : null, check)
    },
  }
})
