"use client"

import { Button } from "@/components/ui/button"
import { OrganizationUserSettingsTable } from "@/drizzle/schema"
import { updateOrganizationUserSettings } from "../actions/organizationUserSettingActions"
import { useRouter } from "next/navigation"
import { FormEvent, useState, useTransition } from "react"

type NotificationSettings = Pick<
  typeof OrganizationUserSettingsTable.$inferSelect,
  "newApplicationEmailNotification" | "minimumRating"
>

export function NotificationsForm({
  notificationSettings,
  canSubscribe,
}: {
  notificationSettings?: NotificationSettings
  canSubscribe: boolean
}) {
  const router = useRouter()
  const [enabled, setEnabled] = useState(
    notificationSettings?.newApplicationEmailNotification ?? false,
  )
  const [minimumRating, setMinimumRating] = useState<number | null>(
    notificationSettings?.minimumRating ?? null,
  )
  const [feedback, setFeedback] = useState<{
    error: boolean
    message: string
  } | null>(null)
  const [isPending, startTransition] = useTransition()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFeedback(null)

    startTransition(async () => {
      const result = await updateOrganizationUserSettings({
        newApplicationEmailNotification: enabled,
        minimumRating,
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
            id="new-application-email-notification"
            type="checkbox"
            checked={enabled}
            onChange={event => setEnabled(event.target.checked)}
            disabled={isPending || (!canSubscribe && !enabled)}
            className="mt-1 size-4 accent-primary"
            aria-describedby="organization-alert-help"
          />
          <div className="space-y-1">
            <label
              htmlFor="new-application-email-notification"
              className="font-medium leading-none"
            >
              Daily cleared-introduction alerts
            </label>
            <p id="organization-alert-help" className="text-sm text-muted-foreground">
              Receive a daily email at 7:00 a.m. Uganda time for new candidate
              introductions cleared for your organization.
            </p>
          </div>
        </div>

        {!canSubscribe && (
          <p className="text-sm text-muted-foreground" role="note">
            An organization member needs
            {" "}application stage or rating permission to subscribe. You can
            still turn off an existing subscription.
          </p>
        )}

        {enabled && (
          <div className="space-y-2">
            <label htmlFor="minimum-rating" className="font-medium">
              Minimum candidate rating
            </label>
            <select
              id="minimum-rating"
              value={minimumRating == null ? "" : String(minimumRating)}
              onChange={event =>
                setMinimumRating(
                  event.target.value === "" ? null : Number(event.target.value),
                )
              }
              disabled={isPending}
              className="border-input focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border bg-transparent px-3 text-sm outline-none focus-visible:ring-[3px]"
              aria-describedby="minimum-rating-help"
            >
              <option value="">Any rating</option>
              {[1, 2, 3, 4, 5].map(rating => (
                <option key={rating} value={rating}>
                  {rating} {rating === 1 ? "star" : "stars"} or higher
                </option>
              ))}
            </select>
            <p id="minimum-rating-help" className="text-sm text-muted-foreground">
              Optional. Only cleared introductions meeting this rating are
              included in the digest.
            </p>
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
