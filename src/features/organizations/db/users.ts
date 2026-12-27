import { db } from "@/drizzle/db";
import { EmployerAccessTable, OrganizationTable } from "@/drizzle/schema";
import { and, eq, notExists } from "drizzle-orm";
import { revalidateOrganizationCache } from "./cache/organization";

export async function insertOrganization(
  organization: typeof OrganizationTable.$inferInsert,
): Promise<void> {
  await db.insert(OrganizationTable).values(organization).onConflictDoNothing();

  revalidateOrganizationCache(organization.id);
}

export async function updateOrganization(
  id: string,
  organization: Partial<typeof OrganizationTable.$inferInsert>,
): Promise<void> {
  await db.update(OrganizationTable).set(organization).where(eq(OrganizationTable.id, id));

  revalidateOrganizationCache(id);
}

export async function deleteOrganization(id: string): Promise<void> {
  // Deleting the legacy directory entry must not cascade through a KORE team.
  await db.delete(OrganizationTable).where(and(eq(OrganizationTable.id, id),
    notExists(db.select().from(EmployerAccessTable).where(eq(EmployerAccessTable.organizationId, id)))));


  revalidateOrganizationCache(id);
}
