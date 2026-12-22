import { JobListingStatus } from "@/drizzle/schema"

type JobListingLocation = {
  locationRequirement?: "in-office" | "hybrid" | "remote"
  city?: string | null
  district?: string | null
}

/**
 * Remote listings do not have a physical location. Keep this normalization in
 * one helper shared by the database insert and update paths.
 */
export function normalizeJobListingLocation<T extends JobListingLocation>(
  data: T,
) {
  if (data.locationRequirement !== "remote") return data

  return {
    ...data,
    city: null,
    district: null,
  }
}

export function getNextJobListingStatus(status: JobListingStatus) {
  switch (status) {
    case "draft":
    case "delisted":
      return "published"
    case "published":
      return "delisted"
    default:
      throw new Error(`Unknown job listing status: ${status satisfies never}`)
  }
}


export function sortJobListingsByStatus(
  a: JobListingStatus,
  b: JobListingStatus
) {
  return JOB_LISTING_STATUS_SORT_ORDER[a] - JOB_LISTING_STATUS_SORT_ORDER[b]
}

const JOB_LISTING_STATUS_SORT_ORDER: Record<JobListingStatus, number> = {
  published: 0,
  draft: 1,
  delisted: 2,
}
