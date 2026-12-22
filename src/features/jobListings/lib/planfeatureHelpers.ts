import { getCurrentOrganization } from "@/services/clerk/lib/getCurrentAuth"
import { getJobListingOrganizationTag } from "../db/cache/jobListings"
import { db } from "@/drizzle/db"
import { JobListingTable } from "@/drizzle/schema"
import { and, count, eq } from "drizzle-orm"
import { cacheTag } from "next/cache"
import { hasPlanFeature } from "@/services/clerk/lib/planFeatures"
import {
  getFeaturedListingLimit,
  getPublishedListingLimit,
} from "./planLimits"

/** Resolve the current Clerk organization's published-listing entitlement. */
export async function getPublishedListingLimitFromPlan() {
  const [post1, post3, post15] = await Promise.all([
    hasPlanFeature("post_1_job_listing"),
    hasPlanFeature("post_3_job_listings"),
    hasPlanFeature("post_15_job_listings"),
  ])

  return getPublishedListingLimit({ post1, post3, post15 })
}

/** Resolve the current Clerk organization's featured-listing entitlement. */
export async function getFeaturedListingLimitFromPlan() {
  const [one, unlimited] = await Promise.all([
    hasPlanFeature("1_featured_job_listing"),
    hasPlanFeature("unlimited_featured_jobs_listings"),
  ])

  return getFeaturedListingLimit({ one, unlimited })
}

export async function hasReachedMaxPublishedJobListings() {
  const { orgId } = await getCurrentOrganization()
  if (orgId == null) return true

  const limit = await getPublishedListingLimitFromPlan()
  if (limit == null) return true

  const currentCount = await getPublishedJobListingsCount(orgId)
  return currentCount >= limit
}

export async function hasReachedMaxFeaturedJobListings() {
  const { orgId } = await getCurrentOrganization()
  if (orgId == null) return true

  const limit = await getFeaturedListingLimitFromPlan()
  if (limit == null || limit === 0) return true
  if (limit === Number.POSITIVE_INFINITY) return false

  const currentCount = await getFeaturedJobListingsCount(orgId)
  return currentCount >= limit
}

async function getPublishedJobListingsCount(orgId: string) {
  "use cache"
  cacheTag(getJobListingOrganizationTag(orgId))

  const [res] = await db
    .select({ count: count() })
    .from(JobListingTable)
    .where(
      and(
        eq(JobListingTable.organizationId, orgId),
        eq(JobListingTable.status, "published"),
      ),
    )

  return res?.count ?? 0
}

async function getFeaturedJobListingsCount(orgId: string) {
  "use cache"
  cacheTag(getJobListingOrganizationTag(orgId))

  const [res] = await db
    .select({ count: count() })
    .from(JobListingTable)
    .where(
      and(
        eq(JobListingTable.organizationId, orgId),
        eq(JobListingTable.isFeatured, true),
      ),
    )

  return res?.count ?? 0
}

