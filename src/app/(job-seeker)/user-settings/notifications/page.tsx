import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { db } from "@/drizzle/db"
import { UserNotificationSettingsTable } from "@/drizzle/schema"
import { NotificationsForm } from "@/features/users/components/NotificationsForm"
import { getUserNotificationSettingsIdTag } from "@/features/users/db/cache/userNotificationSettings"
import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import { cacheTag } from "next/cache"
import { eq } from "drizzle-orm"
import { redirect } from "next/navigation"
import { Suspense } from "react"

export default function NotificationsPage() {
  return (
    <Suspense>
      <NotificationsContent />
    </Suspense>
  )
}

async function NotificationsContent() {
  const { userId } = await getCurrentUser()
  if (userId == null) redirect("/sign-in")

  const notificationSettings = await getNotificationSettings(userId)

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 md:p-10">
      <div>
        <h1 className="text-2xl font-semibold">Notification settings</h1>
        <p className="mt-2 text-muted-foreground">
          Choose whether KORE sends your daily job digest. Alerts are off by
          default and can be changed at any time.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Job seeker alerts</CardTitle>
          <CardDescription>
            The digest covers newly published jobs only; keyword filters are
            optional.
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
          <NotificationsForm notificationSettings={notificationSettings} />
        </CardContent>
      </Card>
    </main>
  )
}

async function getNotificationSettings(userId: string) {
  "use cache"
  cacheTag(getUserNotificationSettingsIdTag(userId))

  return db.query.UserNotificationSettingsTable.findFirst({
    where: eq(UserNotificationSettingsTable.userId, userId),
    columns: {
      aiPrompt: true,
      newJobEmailNotifications: true,
    },
  })
}
