import { localGrant } from "@/services/identity/grant"
import { clerkClient } from "@clerk/nextjs/server"
import { auth, getTrialSession } from "@/services/identity/session"
import { organizations } from "@/services/identity/store"
import { cache } from "react"

const ids = (value?: string) => (value ?? "").split(",").map(id => id.trim()).filter(Boolean)
export const reviewerIds = () => ids(process.env.KORE_REVIEWER_IDS)

export const actor = cache(async () => {
  const { userId, orgId, has } = await auth()
  if (!userId) return null
  const clerk = !(await getTrialSession())
  return {
    userId, orgId,
    verifier: clerk && ids(process.env.KORE_VERIFIER_IDS).includes(userId),
    reviewer: clerk && reviewerIds().includes(userId),
    request: !!orgId && (has({ permission: "org:job_listings:create" }) || has({ permission: "org:job_listings:update" })),
    stage: !!orgId && has({ permission: "org:job_listing_applications:change_stage" }),
    rate: !!orgId && has({ permission: "org:job_listing_applications:change_rating" }),
  }
})

export type Actor = NonNullable<Awaited<ReturnType<typeof actor>>>

// The active organization alone cannot rule out membership in another employer.
export const independent = cache(async (organizationId: string, userId: string) => {
  try {
    if (organizationId.startsWith("zitadel_")) {
      return !(await organizations(userId)).some(org => org.id === organizationId)
    }
    const grant = await localGrant(organizationId, userId)
    if (grant) return grant.denied
    if (userId.startsWith("zitadel_")) return false
    const client = await clerkClient()
    const memberships = await client.organizations.getOrganizationMembershipList({
      organizationId, userId: [userId], limit: 1,
    })
    return memberships.totalCount === 0
  } catch {
    return false
  }
})
