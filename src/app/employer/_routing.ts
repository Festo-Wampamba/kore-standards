import { db } from "@/drizzle/db"
import { JobListingTable } from "@/drizzle/schema"
import { and, desc, eq } from "drizzle-orm"
import { z } from "zod"

// Resolve against the current organization on each navigation. A cached destination
// from the previous session can point to a deleted listing or another employer.
export async function employerDestination(orgId: string) {
  const listing = await db.query.JobListingTable.findFirst({
    where: eq(JobListingTable.organizationId, orgId),
    orderBy: [desc(JobListingTable.createdAt), desc(JobListingTable.id)],
    columns: { id: true },
  })
  return listing ? `/employer/job-listings/${listing.id}` : "/employer/job-listings/new"
}

export async function employerListing(id: string, orgId: string) {
  if (!z.uuid().safeParse(id).success) return undefined
  return db.query.JobListingTable.findFirst({
    where: and(eq(JobListingTable.id, id), eq(JobListingTable.organizationId, orgId)),
  })
}
