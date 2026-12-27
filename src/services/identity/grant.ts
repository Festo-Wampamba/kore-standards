import { eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { EmployerAccessTable, EmployerSubscriptionTable, OrganizationTable } from "@/drizzle/schema"
import { listingPlan } from "./employers"

export async function localGrant(orgId: string) {
  const [row] = await db.select({
    subscription: EmployerSubscriptionTable,
    orgName: OrganizationTable.name,
  }).from(EmployerAccessTable)
    .innerJoin(OrganizationTable, eq(OrganizationTable.id, EmployerAccessTable.organizationId))
    .leftJoin(EmployerSubscriptionTable, eq(EmployerSubscriptionTable.organizationId, EmployerAccessTable.organizationId))
    .where(eq(EmployerAccessTable.organizationId, orgId))
  if (!row) return null
  const sub = row.subscription
  const active = sub?.enabled && (!sub.expiresAt || sub.expiresAt.getTime() > Date.now())
  const features = active ? sub.features : []
  return { orgName: row.orgName, features, plan: listingPlan(active ? sub.slug : "inactive", features) }
}
