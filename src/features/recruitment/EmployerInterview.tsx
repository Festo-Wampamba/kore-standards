import Link from "next/link"
import { RoomLink } from "./RoomLink"
import { CalendarLinks } from "./CalendarLinks"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import type { ApplicationStage, HiringEvent } from "@/drizzle/schema"
import { ReviewForm } from "./ReviewForm"
import { activeAppointment } from "./workflow"

const stageLabels: Record<ApplicationStage, string> = {
  applied: "Submitted",
  interested: "Introduced",
  interviewed: "Interviewed",
  hired: "Hired",
  denied: "Not selected",
}

const kindLabels: Record<HiringEvent["kind"], string> = {
  schedule: "Interview scheduled",
  cancel: "Interview cancelled",
  candidate_confirmed: "Candidate confirmed interview",
  candidate_change_requested: "Candidate requested a change",
  interviewed: "Interview completed",
  hired: "Candidate hired",
  denied: "Candidate not selected",
}

const buttons = {
  schedule: "Save appointment", cancel: "Cancel interview", interviewed: "Save interview feedback",
  hired: "Confirm hire", denied: "Confirm not selected",
}

const messageHelp = "Visible to the candidate. Use 10–1,500 characters."
const inputClass = "block w-full rounded-md border bg-background p-2 text-sm"

function formatEAT(date: Date | null): string | null {
  if (date == null) return null
  return `${date.toLocaleString("en-UG", { timeZone: "Africa/Kampala" })} EAT`
}

function kampalaInputValue(date: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date)
  const value = (type: string) => parts.find(part => part.type === type)?.value ?? "00"
  return `${value("year")}-${value("month")}-${value("day")}T${value("hour")}:${value("minute")}`
}

function HiddenIdentity({ candidateId, version }: { candidateId: string; version: number }) {
  return <>
    <input type="hidden" name="candidateId" value={candidateId} />
    <input type="hidden" name="version" value={version} />
  </>
}

function CandidateMessage({ label = "Candidate-visible message", defaultValue = "" }: {
  label?: string
  defaultValue?: string
}) {
  return <label className="grid w-full min-w-0 gap-1 text-sm">
    <span className="font-medium">{label}</span>
    <Textarea name="message" minLength={10} maxLength={1500} required defaultValue={defaultValue}
      placeholder={messageHelp} />
    <span className="text-muted-foreground">{messageHelp}</span>
  </label>
}

function Confirmation({ interview = false }: { interview?: boolean }) {
  return <label className="flex items-start gap-2 text-sm">
    <input type="checkbox" name="confirmed" value="yes" required className="mt-1 size-4 accent-primary" />
    <span>{interview ? "I completed this interview with the candidate." : "I confirm this final decision and the feedback the candidate will see."}</span>
  </label>
}

function ActionForm({
  id,
  candidateId,
  version,
  action,
  children,
}: {
  id: string
  candidateId: string
  version: number
  action: keyof typeof buttons
  children: React.ReactNode
}) {
  return <ReviewForm id={id}>
    <HiddenIdentity candidateId={candidateId} version={version} />
    {children}
    <Button name="action" value={action}>{buttons[action]}</Button>
  </ReviewForm>
}

export function EmployerInterview({
  id,
  candidateId,
  canManage,
  stage,
  events, slots = [], viewerId,
}: {
  viewerId: string
  slots?: string[]
  id: string
  candidateId: string
  canManage: boolean
  stage: ApplicationStage
  events: HiringEvent[]
}) {
  const version = events[0]?.version ?? 0
  const scheduledAt = activeAppointment(events)
  const latestAppointment = scheduledAt == null ? null : { scheduledAt, message: events.find(event =>
    event.kind === "schedule" && event.scheduledAt?.getTime() === scheduledAt.getTime())?.message ?? "" }
  const appointmentHasStarted = scheduledAt != null && scheduledAt.getTime() <= new Date().getTime()
  const terminal = stage === "hired" || stage === "denied"
  const canSchedule = canManage && !terminal && stage !== "interviewed"
  const canCancel = canManage && !terminal && latestAppointment != null
  const canCompleteInterview = canManage && !terminal && stage !== "interviewed" && latestAppointment != null && appointmentHasStarted
  const canHire = canManage && stage === "interviewed"
  const canDeny = canManage && !terminal

  return <section className="space-y-5 rounded-xl border p-5" aria-labelledby={`employer-interview-${id}-${candidateId}`}>
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
      <div>
        <h3 id={`employer-interview-${id}-${candidateId}`} className="text-lg font-semibold">Interview and hiring timeline</h3>
        <p className="text-sm text-muted-foreground">Current stage: {stageLabels[stage]}</p>
      </div>
      {!canManage && !terminal && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground" role="note">
          You need application stage permission to manage interview and hiring events.
        </p>
      )}
      {terminal && (
        <p className="rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground" role="note">
          The hiring decision is final.
        </p>
      )}
    </div>

    {scheduledAt && <CalendarLinks jobId={id} candidateId={candidateId} scheduledAt={scheduledAt} />}
    {scheduledAt && canManage && events[0]?.kind === "candidate_confirmed" && events[1]?.actorId === viewerId &&
      scheduledAt.getTime()+1800000 > new Date().getTime() && <RoomLink jobId={id} candidateId={candidateId} version={version}/>}
    <Link className="block text-sm underline" href={"/employer/comparison?jobId="+id}>Scorecards and candidate comparison</Link>
    <ol className="relative space-y-4 border-s pl-5" aria-label="Hiring event timeline">
      {events.length === 0 && <li className="text-sm text-muted-foreground">No interview or hiring events recorded yet.</li>}
      {events.map((event, index) => (
        <li key={`${event.version}-${event.kind}-${event.createdAt.toISOString()}-${index}`} className="relative space-y-1">
          <span className="absolute -start-[1.6rem] mt-1 size-3 rounded-full border-2 border-background bg-primary" aria-hidden="true" />
          <p className="font-medium">{kindLabels[event.kind]}</p>
          <p className="text-xs text-muted-foreground">
            {formatEAT(event.createdAt)} · Recorded by {event.kind.startsWith("candidate_") ? "candidate" : "employer"}
          </p>
          {event.scheduledAt != null && (
            <p className="text-sm">Scheduled for {formatEAT(event.scheduledAt)}</p>
          )}
          <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{event.message}</p>
        </li>
      ))}
    </ol>

    {canManage && !terminal && (
      <div className="space-y-4 border-t pt-4">
        {canSchedule && (
          <details open={latestAppointment == null}>
            <summary className="cursor-pointer font-medium">
              {latestAppointment == null ? "Schedule employer interview" : "Reschedule employer interview"}
            </summary>
            <ActionForm id={id} candidateId={candidateId} version={version} action="schedule">
              <label className="grid w-full min-w-0 gap-1 text-sm">
                <span className="font-medium">Kampala time (EAT)</span>
                {slots.length > 0 && <span>Candidate suggestions · {slots.map(s => s.replace("T"," ")).join(" / ")}</span>}
                <input
                  type="datetime-local"
                  name="scheduledAt"
                  required
                  min={kampalaInputValue(new Date())}
                  defaultValue={scheduledAt == null ? slots[0] : kampalaInputValue(scheduledAt)}
                  className={inputClass}
                />
                <span className="text-muted-foreground">
                  Use Uganda time. Include the venue or meeting link in your instructions. The booking holds a 30-minute window for both people.
                </span>
              </label>
              <CandidateMessage label="Appointment instructions for the candidate" defaultValue={latestAppointment?.message ?? ""} />
            </ActionForm>
          </details>
        )}

        {canCancel && (
          <details>
            <summary className="cursor-pointer font-medium">Cancel pending interview</summary>
            <ActionForm id={id} candidateId={candidateId} version={version} action="cancel">
              <CandidateMessage label="Cancellation message for the candidate" />
            </ActionForm>
          </details>
        )}

        {latestAppointment && !appointmentHasStarted && <p className="text-sm">Refresh after the appointment to record interview feedback.</p>}
        {canCompleteInterview && (
          <details open>
            <summary className="cursor-pointer font-medium">Mark interview completed</summary>
            <ActionForm id={id} candidateId={candidateId} version={version} action="interviewed">
              <CandidateMessage label="Interview feedback for the candidate" />
              <Confirmation interview />
            </ActionForm>
          </details>
        )}

        {canHire && (
          <details>
            <summary className="cursor-pointer font-medium">Record hiring decision</summary>
            <ActionForm id={id} candidateId={candidateId} version={version} action="hired">
              <CandidateMessage label="Hiring feedback for the candidate" />
              <Confirmation />
            </ActionForm>
          </details>
        )}

        {canDeny && (
          <details>
            <summary className="cursor-pointer font-medium">Decline candidate</summary>
            <ActionForm id={id} candidateId={candidateId} version={version} action="denied">
              <CandidateMessage label="Decision feedback for the candidate" />
              <Confirmation />
            </ActionForm>
          </details>
        )}
      </div>
    )}
  </section>
}
