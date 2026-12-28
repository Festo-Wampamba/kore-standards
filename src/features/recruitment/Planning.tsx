import { Button } from "@/components/ui/button"
import { ReviewForm } from "./ReviewForm"

const input = "min-w-0 w-full rounded-md border bg-background px-3 py-2 text-sm"
export function mailReady() {
  return process.env.ALERTS_ENABLED === "true" && !!process.env.RESEND_API_KEY &&
    !!process.env.ALERT_FROM_EMAIL && !!process.env.APP_URL
}
export function futureSlots(slots:string[] | null) {
  const now = new Date().getTime()
  return (slots ?? []).filter(s => Date.parse(s + ":00+03:00") > now)
}

export function Availability({id,slots,mail}:{id:string;slots:string[];mail:boolean}) {
  return <details className="rounded-lg border p-4 text-sm">
    <summary className="cursor-pointer font-semibold">My interview availability · {slots.length} times shared</summary>
    <p className="my-3 text-muted-foreground">Offer up to three 30-minute times for this vacancy in Kampala time (EAT). These are suggestions. Clear a time and save to withdraw it.</p>
    <ReviewForm id={id} key={slots.join(",")+String(mail)}>
      {["first","second","third"].map((name,i) => <label key={name} className="grid min-w-0 grow gap-1">
        Option {i+1}<input type="datetime-local" className={input} name={name} defaultValue={slots[i] ?? ""} />
      </label>)}
      {(mailReady() || mail) ? <label className="w-full"><input type="checkbox" name="mail" value="yes" defaultChecked={mail}/> Email me booking changes and an interview reminder</label>
        : <p>Interview updates are available here. Email delivery is currently off.</p>}
      <Button name="action" value="availability">Save availability</Button>
    </ReviewForm>
  </details>
}

export function PoolControls({id,candidateId,pools,subscription}:{id:string;candidateId:string;pools:string[];subscription:"mine"|"other"|"none"}) {
  const identity = <input type="hidden" name="candidateId" value={candidateId}/>
  return <details className="space-y-3 text-sm">
    <summary className="cursor-pointer font-medium break-words">Talent pools · {pools.join(", ") || "Save profile"}</summary>
    {pools.map(pool => <ReviewForm key={pool} id={id}>
      {identity}<input type="hidden" name="pool" value={pool}/>
      <button className="break-words underline" name="action" value="remove_pool">Remove from {pool}</button>
    </ReviewForm>)}
    <ReviewForm id={id} key={JSON.stringify(pools)}>
      {identity}
      <label className="grid min-w-0 grow gap-1">Shared pool name
        <input name="pool" required maxLength={48} className={input} placeholder="e.g. Kampala finance team"/>
      </label>
      <Button name="action" value="save_pool">Add to pool</Button>
    </ReviewForm>
    <p className="text-xs text-muted-foreground">Use role or project names only. Pool labels are shared with this hiring team.</p>
    {(subscription === "mine" || (subscription === "none" && mailReady())) && <ReviewForm id={id}>
      {identity}<button className="underline" name="action" value={subscription === "mine" ? "unsubscribe" : "subscribe"}>
        {subscription === "mine" ? "Stop reply emails" : "Email me when this candidate replies"}
      </button>
    </ReviewForm>}
  </details>
}
