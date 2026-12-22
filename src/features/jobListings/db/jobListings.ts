import { db } from "@/drizzle/db"
import { JobListingApplicationTable, JobListingTable } from "@/drizzle/schema"
import { revalidateJobListingCache } from "./cache/jobListings"
import { and, eq, notExists } from "drizzle-orm"
import { normalizeJobListingLocation } from "../lib/utils"

export async function insertJobListing(
  jobListing: typeof JobListingTable.$inferInsert
) {
  const [newListing] = await db
    .insert(JobListingTable)
    .values(normalizeJobListingLocation(jobListing))
    .returning({
      id: JobListingTable.id,
      organizationId: JobListingTable.organizationId,
    })

  revalidateJobListingCache(newListing)

  return newListing
}

export async function updateJobListing(
  id: string,
  organizationId: string,
  jobListing: Partial<typeof JobListingTable.$inferInsert>
) {
  const updatedListing = await db.transaction(async tx => {
    // Don't change a vacancy under existing applicants. Serialize with apply.
    await tx.select({ id: JobListingTable.id }).from(JobListingTable)
      .where(and(eq(JobListingTable.id, id), eq(JobListingTable.organizationId, organizationId))).for("update")
    const [row] = await tx.update(JobListingTable)
    .set({ ...normalizeJobListingLocation(jobListing), status: "draft", postedAt: null, isFeatured: false,
      reviewRequest: null, requestedBy: null, reviewToken: null, reviewerId: null,
      approvalNote: null, approvedAt: null, approvedBy: null })
    .where(
      and(
        notExists(tx.select({ id: JobListingApplicationTable.jobListingId }).from(JobListingApplicationTable)
          .where(eq(JobListingApplicationTable.jobListingId, id))),
        eq(JobListingTable.id, id),
        eq(JobListingTable.organizationId, organizationId),
      ),
    )
    .returning({
      id: JobListingTable.id,
      organizationId: JobListingTable.organizationId,
    })

    return row
  })

  if (updatedListing != null) revalidateJobListingCache(updatedListing)

  return updatedListing
}

export async function deleteJobListing(id: string, organizationId: string) {
  const [deletedJobListing] = await db
    .delete(JobListingTable)
    .where(
      and(
        eq(JobListingTable.id, id),
        eq(JobListingTable.organizationId, organizationId),
      ),
    )
    .returning({
      id: JobListingTable.id,
      organizationId: JobListingTable.organizationId,
    })

  if (deletedJobListing != null) revalidateJobListingCache(deletedJobListing)

  return deletedJobListing
}
