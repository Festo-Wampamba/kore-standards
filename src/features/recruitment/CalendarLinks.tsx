import { googleCalendarUrl } from "./calendar"

export function CalendarLinks({
  jobId,
  candidateId,
  scheduledAt,
}: {
  jobId: string
  candidateId: string
  scheduledAt: Date
}) {
  const downloadHref = `/api/interview-calendar?jobId=${encodeURIComponent(jobId)}&candidateId=${encodeURIComponent(candidateId)}`
  const googleHref = googleCalendarUrl({ scheduledAt })

  return <div className="flex flex-wrap items-center gap-3" aria-label="Interview calendar links">
    <a
      className="text-sm font-medium underline underline-offset-4"
      href={downloadHref}
      download="kore-interview.ics"
    >
      Download calendar event
    </a>
    <a
      className="text-sm underline underline-offset-4"
      href={googleHref}
      target="_blank"
      rel="noopener noreferrer"
    >
      Add to Google Calendar
    </a>
  </div>
}
