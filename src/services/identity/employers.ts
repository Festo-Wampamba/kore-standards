import { isDeepStrictEqual } from "node:util"
import { z } from "zod"
import { getFeaturedListingLimit, getPublishedListingLimit } from "../../features/jobListings/lib/planLimits"

const memberPage = z.object({
  total_count: z.number().int().positive().max(100),
  data: z.array(z.object({
    role: z.enum(["org:admin", "org:member"]),
    permissions: z.array(z.string().min(1)),
    public_user_data: z.object({ user_id: z.string().regex(/^user_[a-zA-Z0-9]+$/) }),
  })),
})
const subscription = z.object({
  status: z.literal("active"),
  subscription_items: z.array(z.object({
    status: z.literal("active"),
    plan: z.object({
      slug: z.string().min(1),
      features: z.array(z.object({ slug: z.string().min(1) })),
    }),
  })).length(1),
})

export async function employerMembers(id: string, get: (path: string) => Promise<unknown>) {
  if (!/^org_[a-zA-Z0-9]+$/.test(id)) throw new Error("Invalid organization")
  const base = "organizations/" + id
  const directory = await get(base + "/memberships?limit=100")
  const { total_count, data } = memberPage.parse(directory)
  const members = data.map(m => ({
    userId: m.public_user_data.user_id,
    role: m.role === "org:admin" ? "owner" as const : "reviewer" as const,
    permissions: m.permissions.filter(p => /^org:job_listing(s|_applications):/.test(p)).sort(),
  })).sort((a, b) => a.userId.localeCompare(b.userId))
  if (members.length !== total_count || new Set(members.map(m => m.userId)).size !== total_count ||
      !members.some(m => m.role === "owner")) throw new Error("Incomplete membership")
  return members
}

export async function employerSnapshot(id: string, get: (path: string) => Promise<unknown>) {
  const members = await employerMembers(id, get)
  const billing = await get("organizations/" + id + "/billing/subscription")
  const { plan } = subscription.parse(billing).subscription_items[0]
  return { members, slug: plan.slug, features: plan.features.map(f => f.slug).sort() }
}

export type EmployerSnapshot = Awaited<ReturnType<typeof employerSnapshot>>

export function verifiedMember(saved: EmployerSnapshot["members"], live: EmployerSnapshot["members"], userId: string, role: string) {
  if (!isDeepStrictEqual(saved, live)) return null
  return live.find(m => m.userId === userId && m.role === role) ?? null
}

export function listingPlan(slug: string, features: string[]) {
  const published = getPublishedListingLimit({
    post1: features.includes("post_1_job_listing"),
    post3: features.includes("post_3_job_listings"),
    post15: features.includes("post_15_job_listings"),
  }) ?? 0
  const limit = getFeaturedListingLimit({
    one: features.includes("1_featured_job_listing"),
    unlimited: features.includes("unlimited_featured_jobs_listings"),
  }) ?? 0
  const featured = Number.isFinite(limit) ? limit : "unlimited" as const
  return { slug, published, featured }
}
