export type PublishedListingPlanFeatures = {
  post1: boolean
  post3: boolean
  post15: boolean
}

export type FeaturedListingPlanFeatures = {
  one: boolean
  unlimited: boolean
}

/**
 * Pure entitlement mapping. `null` means the plan has no entitlement; a
 * finite value is the maximum number of listings and Infinity is unlimited.
 */
export function getPublishedListingLimit(
  features: PublishedListingPlanFeatures,
): number | null {
  const limits = [
    features.post1 ? 1 : null,
    features.post3 ? 3 : null,
    features.post15 ? 15 : null,
  ].filter((limit): limit is number => limit != null)

  return limits.length === 0 ? null : Math.max(...limits)
}

export function getFeaturedListingLimit(
  features: FeaturedListingPlanFeatures,
): number | null {
  if (features.unlimited) return Number.POSITIVE_INFINITY
  return features.one ? 1 : null
}
