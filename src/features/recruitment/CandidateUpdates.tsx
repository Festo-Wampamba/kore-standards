import { Button } from "@/components/ui/button"
import { ReviewForm } from "./ReviewForm"
import { RoomLink } from "./RoomLink"
import { Availability, futureSlots } from "./Planning"
import { candidatePlan } from "./plans"
import { CalendarLinks } from "./CalendarLinks"
import { candidateUpdates } from "./workflow"
import { BookingResponse } from "./BookingResponse"

const labels = {
  schedule: "Interview scheduled", cancel: "Interview cancelled",
  candidate_confirmed: "Interview confirmed by you",
  candidate_change_requested: "Change requested",
  interviewed: "Interview feedback",
  hired: "Hired", denied: "Not selected",
}
const format = new Intl.DateTimeFormat("en-UG", {
  timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short",
})

export async function CandidateUpdates({ userId, jobId, employer, active }: {
  active: boolean;
  userId: string; jobId: string; employer: string
}) {
  const [latest, ...past] = await candidateUpdates(userId,jobId)
  const plan = await candidatePlan(jobId,userId)
  function entry(event: typeof latest) {
    return <li key={event.version} className="space-y-2 break-words">
      <h3 className="font-semibold">{labels[event.kind]}</h3>
      {event.scheduledAt && <p className="font-medium">
        <time dateTime={event.scheduledAt.toISOString()}>{format.format(event.scheduledAt)} EAT</time>
      </p>}
      <p className="whitespace-pre-wrap">{event.message}</p>
      <p className="text-sm text-muted-foreground">Posted {format.format(event.createdAt)} EAT</p>
    </li>
  }
  return <section aria-label="Employer updates" className="space-y-4 rounded-xl border p-5">
    <h2 className="text-lg font-semibold">Updates from {employer}</h2>
    <section className="space-y-2 rounded-lg border p-4 text-sm" aria-label="Interview summary permission">
      <h3 className="font-medium">Optional AI summary · {plan?.summaryConsentAt ? "Allowed" : "Off"}</h3>
      <p className="text-muted-foreground">Allow this hiring panel to use local AI to select short quotes from its interview scorecards for this application. No audio or video is recorded. KORE stores your choice with this application and does not save the summary.</p>
      <p className="text-muted-foreground">You can withdraw at any time to stop new summaries. People make hiring decisions. Your choice does not change your application stage.</p>
      <ReviewForm id={jobId}>
        <input type="hidden" name="allow" value={plan?.summaryConsentAt ? "no" : "yes"} />
        <Button variant="outline" name="action" value="summary_consent">{plan?.summaryConsentAt ? "Withdraw permission" : "Allow AI summary"}</Button>
      </ReviewForm>
    </section>
    {active && <Availability id={jobId} slots={futureSlots(plan?.slots ?? null)} mail={plan?.mail ?? false} />}
    {active && latest?.scheduledAt && <CalendarLinks jobId={jobId} candidateId={userId} scheduledAt={latest.scheduledAt} />}
    {active && latest?.kind === "candidate_confirmed" && latest.scheduledAt && latest.scheduledAt.getTime()+1800000 > new Date().getTime() &&
      <RoomLink jobId={jobId} candidateId={userId} version={latest.version}/>}
    {latest ? <ul>{entry(latest)}</ul> : <p>KORE introduced you to this employer. Check here for interview details and feedback.</p>}
    {latest?.kind === "schedule" && latest.scheduledAt && latest.scheduledAt.getTime() > new Date().getTime() &&
      <BookingResponse jobId={jobId} candidateId={userId} version={latest.version} scheduledAt={latest.scheduledAt} />}
    {past.length > 0 && <details>
      <summary className="cursor-pointer text-sm">Previous updates ({past.length})</summary>
      <ol className="mt-3 space-y-4 text-sm">{past.map(entry)}</ol>
    </details>}
  </section>
}
