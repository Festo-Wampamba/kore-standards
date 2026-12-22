import { db } from "@/drizzle/db"
import { JobListingTable as jobs, OrganizationTable as employers } from "@/drizzle/schema"
import { and, eq, inArray, isNotNull } from "drizzle-orm"

export function publicVacancy() {
  return and(
    eq(jobs.status, "published"), isNotNull(jobs.approvedAt),
    inArray(jobs.organizationId, db.select({ id: employers.id }).from(employers)
      .where(isNotNull(employers.verifiedAt))),
  )
}
