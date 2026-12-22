import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { db } from "@/drizzle/db"
import { OrganizationUserSettingsTable } from "@/drizzle/schema"
import { NotificationsForm } from "@/features/organizations/components/NotificationsForm"
import { getOrganizationUserSettingsIdTag } from "@/features/organizations/db/cache/organizationUserSettings"
import {
  getCurrentOrganization,
  getCurrentUser,
} from "@/services/clerk/lib/getCurrentAuth"
import { hasOrgUserPermission } from "@/services/clerk/lib/orgUserPermissions"
import { and, eq } from "drizzle-orm"
import { cacheTag } from "next/cache"
import { redirect } from "next/navigation"
import { Suspense } from "react"

export default function EmployerUserSettingsPage() {
  return (
    <Suspense>
      <EmployerUserSettingsContent />
    </Suspense>
  )
}

async function EmployerUserSettingsContent() {
  const { userId } = await getCurrentUser()
  const { orgId } = await getCurrentOrganization()
  if (userId == null) redirect("/sign-in")
  if (orgId == null) redirect("/organization/select")

  const notificationSettings = await getNotificationSettings({
    userId,
    organizationId: orgId,
  })
  const canSubscribe =
    (await hasOrgUserPermission("org:job_listing_applications:change_stage")) ||
    (await hasOrgUserPermission("org:job_listing_applications:change_rating"))

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 md:p-10">
      <div>
        <h1 className="text-2xl font-semibold">Organization notification settings</h1>
        <p className="mt-2 text-muted-foreground">
          Choose whether KORE sends your team a daily digest of cleared
          introductions. Alerts are off by default.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Recruiter alerts</CardTitle>
          <CardDescription>
            The digest covers cleared introductions only and is scoped to this
            organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {process.env.ALERTS_ENABLED !== "true" && (
            <p
              className="mb-5 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm"
              role="status"
            >
              Email delivery is currently disabled. Your preference will be
              saved, but no daily email will be sent until alerts are enabled.
            </p>
          )}
          <NotificationsForm
            notificationSettings={notificationSettings}
            canSubscribe={canSubscribe}
          />
        </CardContent>
      </Card>
    </main>
  )
}

async function getNotificationSettings({
  userId,
  organizationId,
}: {
  userId: string
  organizationId: string
}) {
  "use cache"
  cacheTag(getOrganizationUserSettingsIdTag({ userId, organizationId }))

  return db.query.OrganizationUserSettingsTable.findFirst({
    where: and(
      eq(OrganizationUserSettingsTable.userId, userId),
      eq(OrganizationUserSettingsTable.organizationId, organizationId),
    ),
    columns: {
      newApplicationEmailNotification: true,
      minimumRating: true,
    },
  })
}
