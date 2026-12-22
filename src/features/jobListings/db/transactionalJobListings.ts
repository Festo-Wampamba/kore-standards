import { db } from "@/drizzle/db"
import { JobListingTable, OrganizationTable } from "@/drizzle/schema"
import { and, count, eq } from "drizzle-orm"
import { getNextJobListingStatus } from "../lib/utils"

type ListingTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

type JobListingMutationFailure = {
  ok: false
  reason: "unverified" | "not_found" | "limit_reached" | "not_published"
}

type JobListingMutationSuccess = {
  ok: true
  listing: {
    id: string
    organizationId: string
  }
}

export type JobListingMutationResult =
  | JobListingMutationFailure
  | JobListingMutationSuccess

/**
 * Serialize all listing-limit mutations for an organization. Locking the
 * stable organization row is important: a COUNT(*) alone does not lock the
 * rows counted, so two concurrent transactions could otherwise both pass the
 * plan check.
 */
async function lockOrganization(
  tx: ListingTransaction,
  organizationId: string,
) {
  const [organization] = await tx
    .select({ id: OrganizationTable.id, verifiedAt: OrganizationTable.verifiedAt })
    .from(OrganizationTable)
    .where(eq(OrganizationTable.id, organizationId))
    .for("update")

  return organization
}

async function getLockedListing(
  tx: ListingTransaction,
  id: string,
  organizationId: string,
) {
  const [listing] = await tx
    .select()
    .from(JobListingTable)
    .where(
      and(
        eq(JobListingTable.id, id),
        eq(JobListingTable.organizationId, organizationId),
      ),
    )
    .for("update")

  return listing
}

async function getPublishedCount(
  tx: ListingTransaction,
  organizationId: string,
) {
  const [result] = await tx
    .select({ count: count() })
    .from(JobListingTable)
    .where(
      and(
        eq(JobListingTable.organizationId, organizationId),
        eq(JobListingTable.status, "published"),
      ),
    )

  return result?.count ?? 0
}

async function getFeaturedCount(
  tx: ListingTransaction,
  organizationId: string,
) {
  const [result] = await tx
    .select({ count: count() })
    .from(JobListingTable)
    .where(
      and(
        eq(JobListingTable.organizationId, organizationId),
        eq(JobListingTable.isFeatured, true),
      ),
    )

  return result?.count ?? 0
}

/**
 * Toggle a listing's status while enforcing the published-listing limit from
 * the same transaction that performs the write. `null` means no publishing
 * entitlement. The current row is re-read under the organization lock so no
 * cached count or stale listing can authorize the mutation.
 */
export async function toggleJobListingStatusAtomically({
  id,
  organizationId,
  maxPublished,
}: {
  id: string
  organizationId: string
  maxPublished: number | null
}): Promise<JobListingMutationResult> {
  return db.transaction(async (tx) => {
    const organization = await lockOrganization(tx, organizationId)
    if (!organization) {
      return { ok: false, reason: "not_found" as const }
    }

    const listing = await getLockedListing(tx, id, organizationId)
    if (listing == null) return { ok: false, reason: "not_found" as const }

    const nextStatus = getNextJobListingStatus(listing.status)
    if (nextStatus === "published") {
      if (!organization.verifiedAt || !listing.approvedAt) {
        return { ok: false, reason: "unverified" as const }
      }
      if (maxPublished == null) {
        return { ok: false, reason: "limit_reached" as const }
      }

      const publishedCount = await getPublishedCount(tx, organizationId)
      if (publishedCount >= maxPublished) {
        return { ok: false, reason: "limit_reached" as const }
      }
    }

    const [updatedListing] = await tx
      .update(JobListingTable)
      .set({
        status: nextStatus,
        isFeatured: nextStatus === "published" ? undefined : false,
        postedAt:
          nextStatus === "published" && listing.postedAt == null
            ? new Date()
            : undefined,
      })
      .where(
        and(
          eq(JobListingTable.id, id),
          eq(JobListingTable.organizationId, organizationId),
          eq(JobListingTable.status, listing.status),
        ),
      )
      .returning({
        id: JobListingTable.id,
        organizationId: JobListingTable.organizationId,
      })

    if (updatedListing == null) {
      return { ok: false, reason: "not_found" as const }
    }

    return { ok: true, listing: updatedListing }
  })
}

/**
 * Toggle featured state under the same organization lock used by publishing.
 * Feature limits only apply when enabling the flag; unfeaturing remains
 * possible even if a plan is later downgraded.
 */
export async function toggleJobListingFeaturedAtomically({
  id,
  organizationId,
  maxFeatured,
}: {
  id: string
  organizationId: string
  maxFeatured: number | null
}): Promise<JobListingMutationResult> {
  return db.transaction(async (tx) => {
    const organization = await lockOrganization(tx, organizationId)
    if (!organization) {
      return { ok: false, reason: "not_found" as const }
    }

    const listing = await getLockedListing(tx, id, organizationId)
    if (listing == null) return { ok: false, reason: "not_found" as const }
    if (listing.status !== "published") {
      return { ok: false, reason: "not_published" as const }
    }

    const nextFeatured = !listing.isFeatured
    if (nextFeatured) {
      if (!organization.verifiedAt || !listing.approvedAt) {
        return { ok: false, reason: "unverified" as const }
      }
      if (maxFeatured == null) {
        return { ok: false, reason: "limit_reached" as const }
      }

      if (maxFeatured !== Number.POSITIVE_INFINITY) {
        const featuredCount = await getFeaturedCount(tx, organizationId)
        if (featuredCount >= maxFeatured) {
          return { ok: false, reason: "limit_reached" as const }
        }
      }
    }

    const [updatedListing] = await tx
      .update(JobListingTable)
      .set({ isFeatured: nextFeatured })
      .where(
        and(
          eq(JobListingTable.id, id),
          eq(JobListingTable.organizationId, organizationId),
          eq(JobListingTable.status, "published"),
          eq(JobListingTable.isFeatured, listing.isFeatured),
        ),
      )
      .returning({
        id: JobListingTable.id,
        organizationId: JobListingTable.organizationId,
      })

    if (updatedListing == null) {
      return { ok: false, reason: "not_found" as const }
    }

    return { ok: true, listing: updatedListing }
  })
}
