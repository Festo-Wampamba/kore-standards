"use server"

import { ensureUser } from "@/services/clerk/lib/ensureUser"
import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import { updateUserNotificationSettings as updateUserNotificationSettingsDb } from "@/features/users/db/userNotificationSettings"
import {
  getUserNotificationSettingsGlobalTag,
  getUserNotificationSettingsIdTag,
} from "@/features/users/db/cache/userNotificationSettings"
import { updateTag } from "next/cache"
import { userNotificationSettingsSchema } from "./schemas"

export async function updateUserNotificationSettings(unsafeData: unknown) {
  const { userId } = await getCurrentUser()
  if (userId == null) {
    return {
      error: true,
      message: "You must be signed in to update notification settings.",
    } as const
  }

  const parsed = userNotificationSettingsSchema.safeParse(unsafeData)
  if (!parsed.success) {
    return {
      error: true,
      message: "Enter valid notification settings and try again.",
    } as const
  }

  if (!(await ensureUser(userId))) {
    return {
      error: true,
      message: "Your account is not ready for notification settings yet.",
    } as const
  }

  await updateUserNotificationSettingsDb(userId, parsed.data)
  updateTag(getUserNotificationSettingsGlobalTag())
  updateTag(getUserNotificationSettingsIdTag(userId))

  return {
    error: false,
    message: "Notification settings saved.",
  } as const
}
