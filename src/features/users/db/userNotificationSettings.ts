import { db } from "@/drizzle/db";
import { UserNotificationSettingsTable } from "@/drizzle/schema";
import { revalidateUserNotificationSettingsCache } from "./cache/userNotificationSettings";

export async function insertUserNotificationSettings(
  settings: typeof UserNotificationSettingsTable.$inferInsert
): Promise<void> {
  await db
    .insert(UserNotificationSettingsTable)
    .values(settings)
    .onConflictDoNothing();

  revalidateUserNotificationSettingsCache(settings.userId);
}

export async function updateUserNotificationSettings(
  userId: string,
  settings: Omit<
    typeof UserNotificationSettingsTable.$inferInsert,
    "userId" | "createdAt" | "updatedAt"
  >,
): Promise<void> {
  await db
    .insert(UserNotificationSettingsTable)
    .values({ userId, ...settings })
    .onConflictDoUpdate({
      target: UserNotificationSettingsTable.userId,
      set: { ...settings, updatedAt: new Date() },
    });

  revalidateUserNotificationSettingsCache(userId);
}
