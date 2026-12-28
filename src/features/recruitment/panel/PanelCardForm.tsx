"use client"

import { useActionState } from "react"
import { savePanelCard, type PanelActionState } from "./actions"

const input = "w-full rounded-md border bg-background px-3 py-2 text-sm"
const criteria = [
  ["technical", "Technical judgement"],
  ["communication", "Communication"],
  ["problemSolving", "Problem solving"],
] as const

export function PanelCardForm({
  jobListingId,
  userId,
  initial,
}: {
  jobListingId: string
  userId: string
  initial?: {
    technical: number
    communication: number
    problemSolving: number
    evidence: string
    recommendation: "advance" | "discuss" | "decline"
  }
}) {
  const [state, action, pending] = useActionState<PanelActionState, FormData>(savePanelCard, null)
  return <form action={action} className="space-y-3 rounded-lg border bg-muted/20 p-4">
    <input type="hidden" name="jobListingId" value={jobListingId} />
    <input type="hidden" name="userId" value={userId} />
    <fieldset disabled={pending} className="space-y-3 disabled:opacity-60">
      <legend className="font-medium">Your independent scorecard</legend>
      <div className="grid gap-3 sm:grid-cols-3">
        {criteria.map(([name, label]) => <label key={name} className="grid gap-1 text-sm">
          <span>{label}</span>
          <select required className={input} name={name} defaultValue={initial?.[name] ?? ""}>
            <option value="" disabled>{initial ? "Select score" : "Select a score"}</option>
            {[0, 1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value} / 5</option>)}
          </select>
        </label>)}
      </div>
      <label className="grid gap-1 text-sm">
        <span>Evidence from the interview</span>
        <textarea className={`${input} min-h-24`} name="evidence" minLength={1} maxLength={4000}
          required defaultValue={initial?.evidence ?? ""}
          placeholder="Record a concrete example and what the panel observed." />
      </label>
      <label className="grid gap-1 text-sm">
        <span>Recommendation</span>
          <select required className={input} name="recommendation" defaultValue={initial?.recommendation ?? ""}>
            <option value="" disabled>Select a recommendation</option>
          <option value="advance">Advance to the next step</option>
          <option value="discuss">Discuss with the panel</option>
          <option value="decline">Do not advance</option>
        </select>
      </label>
      <button type="submit" className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">
        {pending ? "Saving…" : "Save scorecard"}
      </button>
    </fieldset>
    {state && <p role="status" className={state.ok ? "text-sm text-emerald-700 dark:text-emerald-300" : "text-sm text-destructive"}>{state.message}</p>}
  </form>
}
