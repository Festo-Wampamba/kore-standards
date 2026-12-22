import { clerkClient } from "@clerk/nextjs/server"
import { db } from "@/drizzle/db"
import { OrganizationTable } from "@/drizzle/schema"
import { insertOrganization } from "@/features/organizations/db/users"
import { eq } from "drizzle-orm"

// Only called with the active session's orgId after checking create permission.
// A first listing can precede delivery of the organization.created webhook.
export async function ensureOrganization(orgId: string) {
  const stored = await db.query.OrganizationTable.findFirst({
    where: eq(OrganizationTable.id, orgId), columns: { id: true },
  })
  if (stored) return
  const client = await clerkClient()
  const org = await client.organizations.getOrganization({ organizationId: orgId })
  await insertOrganization({
    id: org.id, name: org.name, imageUrl: org.imageUrl,
    createdAt: new Date(org.createdAt), updatedAt: new Date(org.updatedAt),
  })
}
