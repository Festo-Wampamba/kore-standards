"use client"

import { useRouter } from "next/navigation"
import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { scoreCard } from "./validation"

const limits = { required:true, minLength:10, maxLength:1500 }
export function ReviewerControls({ identity, criteria, resume, scheduled, ready }: {
  identity:{ jobId:string; candidateId:string; attemptId:string; revision:number }
  criteria:string[]; resume:boolean; scheduled:boolean; ready:boolean
}) {
  const router = useRouter()
  const [pending,setPending] = useState(false)
  const [message,setMessage] = useState("")
  const [scores,setScores] = useState(criteria.map(() => ""))
  const card = scores.every(Boolean) && scoreCard(scores.map(value => ({points:Number(value),evidence:""})))

  async function send(event:FormEvent<HTMLFormElement>,action:"schedule"|"review") {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const time = new Date(form.get("time") + ":00+03:00")
    if (action === "schedule" && !(time.getTime() > Date.now())) {
      setMessage("Choose a future time in Kampala.")
      return
    }
    const fields = action === "schedule" ? {scheduledAt:time.toISOString(),instructions:form.get("instructions")} : {
      decision:form.get("decision"), reason:form.get("reason"), feedback:form.get("feedback"),
      liveConfirmed:form.has("confirmed"),
      evidence:scores.map((value,i) => ({points:Number(value),evidence:form.get("evidence"+i)})),
    }
    setPending(true)
    setMessage("")
    try {
      const response = await fetch("/api/interviews",{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({...identity,action,...fields})})
      if (!response.ok) setMessage((await response.json()).error || "Check the form and retry.")
      else {
        setMessage("Saved.")
        router.refresh()
        return
      }
    } catch { setMessage("Could not confirm the update. Refresh to check the saved state.") }
    setPending(false)
  }

  return <>
    <details open={!scheduled}>
      <summary className="cursor-pointer">{scheduled ? "Reschedule" : "Schedule"} live interview</summary>
      <form className="mt-3 grid gap-3" onSubmit={e=>send(e,"schedule")}>
        <label>Kampala time (EAT)
          <input type="datetime-local" required name="time" className="block max-w-full rounded-md border p-2" />
        </label>
        <label>Instructions visible to the candidate (10–1,500 characters)
          <Textarea name="instructions" {...limits} placeholder="Include a meeting place or link and how to request accommodations." />
        </label>
        <Button disabled={pending}>Save appointment</Button>
      </form>
    </details>
    {scheduled && !ready && <Button variant="outline" onClick={()=>router.refresh()}>Refresh after the interview</Button>}
    {ready && <form className="grid gap-4" onSubmit={e=>send(e,"review")}>
      <p>Use the rubric above. Write 10–1,500 characters in each note.</p>
      {criteria.map((criterion,i)=><fieldset className="grid gap-2" key={i}>
        <legend className="font-medium">{i+1}. {criterion}</legend>
        <select required aria-label={"Points for "+criterion} className="rounded-md border bg-background p-2"
          value={scores[i]} onChange={e=>setScores(scores.map((v,j)=>i===j?e.target.value:v))}>
          <option value="">Choose points</option>
          {[0,1,2,3,4].map(n=><option value={n} key={n}>{n} / 4</option>)}
        </select>
        <label>Observed evidence<Textarea name={"evidence"+i} {...limits} /></label>
      </fieldset>)}
      <p aria-live="polite">{card && "Total "+card.score+"% · "}80% and 85% are pilot benchmarks only. Decide using the evidence.</p>
      <label>Internal reason<Textarea name="reason" {...limits} /></label>
      <label>Feedback shared with the candidate<Textarea name="feedback" {...limits} /></label>
      <label><input type="checkbox" name="confirmed" required /> I completed the live interview with this candidate.</label>
      <select name="decision" required aria-label="Review decision" defaultValue="" className="rounded-md border bg-background p-2">
        <option value="">Choose a decision</option>
        <option disabled={!resume} value="advance">Introduce to employer</option>
        <option value="retry">Invite another attempt</option>
        <option value="decline">Do not introduce</option>
      </select>
      <Button disabled={pending}>Record decision and share feedback</Button>
    </form>}
    <p role="status">{message}</p>
  </>
}
