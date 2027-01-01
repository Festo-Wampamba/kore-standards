"use client"

import { useState, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { requestBrief } from "./brief-action"
import type { Brief } from "./brief"

export function InterviewBrief({ jobId, candidateId }: { jobId:string; candidateId:string }) {
  const [result, setResult] = useState<Brief | null>()
  const [busy,start] = useTransition()
  return <section className="space-y-2 rounded-lg border p-4 text-sm" aria-label="Interview summary">
    <h3 className="font-medium">Interview summary</h3>
    <p className="text-muted-foreground">With candidate permission, select a passage from each of the six most recent scorecards. Check the full evidence before deciding.</p>
    <Button variant="outline" disabled={busy} onClick={() => {
      if (result) return setResult(undefined)
      start(async () => {
        try { setResult(await requestBrief(jobId,candidateId)) }
        catch { setResult(null) }
      })
    }}>{busy ? "Selecting evidence…" : result ? "Clear summary" : "Summarize scorecards"}</Button>
    <div aria-live="polite" className="space-y-2">
      {result === null && <p>Summary unavailable. Candidate permission and current panel access are required.</p>}
      {result && <>
        <p className="text-xs text-muted-foreground">{result.method === "Local AI" ? "Local AI · selected quotations" : "AI unavailable · first passages shown"}</p>
        {result.excerpts.map((item,i) => <blockquote key={i} className="break-words border-l-2 border-primary pl-3">
          <span className="block text-xs font-medium">{item.name}</span>{item.text}
        </blockquote>)}
      </>}
    </div>
  </section>
}
