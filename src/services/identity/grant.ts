import { and, eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { EmployerAccessTable, EmployerSubscriptionTable, OrganizationMembershipTable, OrganizationTable } from "@/drizzle/schema"
import { listingPlan } from "./employers"
import { teamPermissions } from "./policy"

// null means an unmigrated employer. A missing member on a migrated team must
// never fall through to permissions from a Clerk session.
export async function localGrant(orgId: string, userId: string) {
  const [row] = await db.select({
    subscription: EmployerSubscriptionTable,
    orgName: OrganizationTable.name,
    role: OrganizationMembershipTable.role,
    imported: OrganizationMembershipTable.importedPermissions,
  }).from(EmployerAccessTable)
    .innerJoin(OrganizationTable, eq(OrganizationTable.id, EmployerAccessTable.organizationId))
    .leftJoin(EmployerSubscriptionTable, eq(EmployerSubscriptionTable.organizationId, EmployerAccessTable.organizationId))
    .leftJoin(OrganizationMembershipTable, and(eq(OrganizationMembershipTable.organizationId, EmployerAccessTable.organizationId),
      eq(OrganizationMembershipTable.userId, userId)))
    .where(eq(EmployerAccessTable.organizationId, orgId))
  if (!row) return null
  if (!row.role) return { denied: true } as const
  const sub = row.subscription
  const status = !sub ? "missing" : !sub.enabled ? "suspended" :
    sub.expiresAt && sub.expiresAt.getTime() <= Date.now() ? "expired" : "active"
  const active = sub && status === "active"
  const features = active ? sub.features : []
  return { denied: false as const, orgName: row.orgName, role: row.role,
    permissions: teamPermissions(row.role, row.imported), features,
    plan: listingPlan(active ? sub.slug : "inactive", features),
    subscription: { status, slug: sub?.slug ?? "missing", revision: sub?.revision ?? 0, expiresAt: sub?.expiresAt ?? null },
  }
}
