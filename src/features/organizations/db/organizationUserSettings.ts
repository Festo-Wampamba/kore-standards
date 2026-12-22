import { db } from "@/drizzle/db"
import { OrganizationUserSettingsTable } from "@/drizzle/schema"
import { revalidateOrganizationUserSettingsCache } from "./cache/organizationUserSettings"

export async function updateOrganizationUserSettings(
  {
    userId,
    organizationId,
  }: {
    userId: string
    organizationId: string
  },
  settings: Omit<
    typeof OrganizationUserSettingsTable.$inferInsert,
    "userId" | "organizationId" | "createdAt" | "updatedAt"
  >,
): Promise<void> {
  await db
    .insert(OrganizationUserSettingsTable)
    .values({ userId, organizationId, ...settings })
    .onConflictDoUpdate({
      target: [
        OrganizationUserSettingsTable.userId,
        OrganizationUserSettingsTable.organizationId,
      ],
      set: { ...settings, updatedAt: new Date() },
    })

  revalidateOrganizationUserSettingsCache({ userId, organizationId })
}
