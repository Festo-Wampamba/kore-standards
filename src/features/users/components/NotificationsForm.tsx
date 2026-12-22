"use client"

import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { UserNotificationSettingsTable } from "@/drizzle/schema"
import { updateUserNotificationSettings } from "../actions/userNotificationSettingsActions"
import { useRouter } from "next/navigation"
import { FormEvent, useState, useTransition } from "react"

type NotificationSettings = Pick<
  typeof UserNotificationSettingsTable.$inferSelect,
  "newJobEmailNotifications" | "aiPrompt"
>

export function NotificationsForm({
  notificationSettings,
}: {
  notificationSettings?: NotificationSettings
}) {
  const router = useRouter()
  const [enabled, setEnabled] = useState(
    notificationSettings?.newJobEmailNotifications ?? false,
  )
  const [keywords, setKeywords] = useState(notificationSettings?.aiPrompt ?? "")
  const [feedback, setFeedback] = useState<{
    error: boolean
    message: string
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    startTransition(async () => {
      const result = await updateUserNotificationSettings({
        newJobEmailNotifications: enabled,
        aiPrompt: keywords,
      })
      setFeedback(result)
      if (!result.error) router.refresh()
    })
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <section className="space-y-4 rounded-lg border p-4">
        <div className="flex items-start gap-3">
          <input
            id="new-job-email-notifications"
            type="checkbox"
            checked={enabled}
            onChange={event => setEnabled(event.target.checked)}
            disabled={isPending}
            className="mt-1 size-4 accent-primary"
          />
          <div className="space-y-1">
            <label
              htmlFor="new-job-email-notifications"
              className="font-medium leading-none"
            >
              Daily job alerts
            </label>
            <p className="text-sm text-muted-foreground">
              Receive a daily email at 7:00 a.m. Uganda time for newly published
              jobs that match your interests.
            </p>
          </div>
        </div>

        {enabled && (
          <div className="space-y-2">
            <label htmlFor="job-keyword-filters" className="font-medium">
              Job keyword filters
            </label>
            <p id="job-keyword-filters-help" className="text-sm text-muted-foreground">
              Optional comma-separated keywords. A job matches when any keyword
              appears in its title, description, city, or district.
            </p>
            <Textarea
              id="job-keyword-filters"
              value={keywords}
              onChange={event => setKeywords(event.target.value)}
              maxLength={500}
              placeholder="e.g. accounting, Kampala, customer service"
              aria-describedby="job-keyword-filters-help"
            />
          </div>
        )}
      </section>

      {feedback != null && (
        <p
          className={feedback.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}
          role={feedback.error ? "alert" : "status"}
          aria-live="polite"
        >
          {feedback.message}
        </p>
      )}

      <Button type="submit" disabled={isPending} className="w-full sm:w-auto">
        {isPending ? "Saving…" : "Save notification settings"}
      </Button>
    </form>
  )
}
