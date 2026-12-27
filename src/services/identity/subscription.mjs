import { z } from "zod"

export const catalog = {
  free_org: ["job_listings", "starter_tier", "job_listing_applications"],
  enterprise: ["post_15_job_listings", "unlimited_featured_jobs_listings", "job_listings",
    "job_listing_applications", "create_job_listings", "manage_applicant_workflow"],
}
export const change = z.object({
  organizationId: z.string().regex(/^org_[a-zA-Z0-9]+$/),
  revision: z.number().int().positive(),
  plan: z.enum(["free_org", "enterprise", "suspend"]),
  expiresAt: z.string().datetime().nullable(),
}).strict()
