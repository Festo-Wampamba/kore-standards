export type PublishedListingPlanFeatures = {
  post1: boolean
  post3: boolean
  post15: boolean
}

export type FeaturedListingPlanFeatures = {
  one: boolean
  unlimited: boolean
}

export type ListingLimit = number | null

/**
 * Pure entitlement mapping. `null` means the plan has no entitlement; a
 * finite value is the maximum number of listings and Infinity is unlimited.
 */
export function getPublishedListingLimit(
  features: PublishedListingPlanFeatures,
): ListingLimit {
  const limits = [
    features.post1 ? 1 : null,
    features.post3 ? 3 : null,
    features.post15 ? 15 : null,
  ].filter((limit): limit is number => limit != null)

  return limits.length === 0 ? null : Math.max(...limits)
}

export function getFeaturedListingLimit(
  features: FeaturedListingPlanFeatures,
): ListingLimit {
  if (features.unlimited) return Number.POSITIVE_INFINITY
  return features.one ? 1 : null
}

/**
 * Return whether a usage count has exhausted its entitlement. A null limit
 * means the feature is not included; Infinity is the explicit unlimited
 * entitlement used by the Clerk feature mapping.
 */
export function hasReachedListingLimit(used: number, limit: ListingLimit): boolean {
  if (limit == null) return true
  if (limit === Number.POSITIVE_INFINITY) return false
  return used >= limit
}
