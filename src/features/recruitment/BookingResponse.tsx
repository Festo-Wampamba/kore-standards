import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { ReviewForm } from "./ReviewForm"

const inputClass = "block w-full rounded-md border bg-background p-2 text-sm"
const messageHelp = "Use 10–1,500 characters."

function Identity({ candidateId, version }: { candidateId: string; version: number }) {
  return <>
    <input type="hidden" name="candidateId" value={candidateId} />
    <input type="hidden" name="version" value={version} />
  </>
}

export function BookingResponse({
  jobId,
  candidateId,
  version,
  scheduledAt,
}: {
  jobId: string
  candidateId: string
  version: number
  scheduledAt: Date
}) {
  const time = scheduledAt.toLocaleString("en-UG", {
    timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short",
  })
  return <section className="space-y-3 rounded-lg border bg-muted/20 p-4" aria-label="Interview booking response">
    <div>
      <h3 className="font-semibold">Please respond to this interview booking</h3>
      <p className="text-sm text-muted-foreground">Scheduled for {time} EAT. The original time remains held until the employer reschedules or cancels it. Confirm the appointment or tell the employer what needs to change.</p>
    </div>
    <div className="flex flex-wrap gap-3">
      <ReviewForm id={jobId}>
        <Identity candidateId={candidateId} version={version} />
        <input type="hidden" name="message" value="I confirm the scheduled interview appointment." />
        <Button name="action" value="confirm">Confirm interview</Button>
      </ReviewForm>
      <details className="w-full">
        <summary className="cursor-pointer text-sm font-medium">Request a change</summary>
        <ReviewForm id={jobId}>
          <Identity candidateId={candidateId} version={version} />
          <label className="grid w-full gap-1 text-sm">
            <span className="font-medium">What should the employer change?</span>
            <Textarea name="message" minLength={10} maxLength={1500} required className={inputClass}
              placeholder={messageHelp} />
            <span className="text-muted-foreground">{messageHelp}</span>
          </label>
          <Button name="action" value="request_change" variant="outline">Request change</Button>
        </ReviewForm>
      </details>
    </div>
  </section>
}
