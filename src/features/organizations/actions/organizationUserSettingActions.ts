"use server"

import { updateOrganizationUserSettings as updateOrganizationUserSettingsDb } from "@/features/organizations/db/organizationUserSettings"
import { ensureOrganization } from "@/services/clerk/lib/ensureOrganization"
import { ensureUser } from "@/services/clerk/lib/ensureUser"
import {
  getCurrentOrganization,
  getCurrentUser,
} from "@/services/clerk/lib/getCurrentAuth"
import { hasOrgUserPermission } from "@/services/clerk/lib/orgUserPermissions"
import {
  getOrganizationUserSettingsGlobalTag,
  getOrganizationUserSettingsIdTag,
} from "@/features/organizations/db/cache/organizationUserSettings"
import { updateTag } from "next/cache"
import { organizationUserSettingsSchema } from "./schemas"

const subscriptionPermissions = [
  "org:job_listing_applications:change_stage",
  "org:job_listing_applications:change_rating",
] as const

export async function updateOrganizationUserSettings(unsafeData: unknown) {
  const { userId } = await getCurrentUser()
  const { orgId } = await getCurrentOrganization()
  if (userId == null || orgId == null) {
    return {
      error: true,
      message: "You must be signed in to update organization alerts.",
    } as const
  }

  const parsed = organizationUserSettingsSchema.safeParse(unsafeData)
  if (!parsed.success) {
    return {
      error: true,
      message: "Enter valid organization notification settings and try again.",
    } as const
  }

  if (
    parsed.data.newApplicationEmailNotification &&
    !(await hasOrgUserPermission(subscriptionPermissions[0])) &&
    !(await hasOrgUserPermission(subscriptionPermissions[1]))
  ) {
    return {
      error: true,
      message:
        "You need application stage or rating permission to subscribe to cleared-introduction alerts.",
    } as const
  }

  if (!(await ensureUser(userId))) {
    return {
      error: true,
      message: "Your account is not ready for organization alerts yet.",
    } as const
  }

  await ensureOrganization(orgId)
  await updateOrganizationUserSettingsDb(
    { userId, organizationId: orgId },
    parsed.data,
  )
  updateTag(getOrganizationUserSettingsGlobalTag())
  updateTag(getOrganizationUserSettingsIdTag({ userId, organizationId: orgId }))

  return {
    error: false,
    message: "Organization notification settings saved.",
  } as const
}
