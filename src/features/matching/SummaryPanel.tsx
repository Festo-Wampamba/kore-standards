"use client"

import { useRouter } from "next/navigation"
import { useEffect, useTransition } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { skillMentions } from "../vetting/skills"
import { refreshSummary } from "./summaryActions"

export function SummaryPanel({ summary, state }: { summary: string | null, state: string }) {
  const [busy, start] = useTransition()
  const router = useRouter()
  const skills = summary ? skillMentions(summary) : []
  useEffect(() => {
    if (state !== "pending" || summary) return
    const timers = [2500, 6000, 12000, 24000].map(ms => setTimeout(() => router.refresh(), ms))
    return () => timers.forEach(clearTimeout)
  }, [router, state, summary])
  return <section className="space-y-3 rounded-lg border p-4">
    <h2 className="font-semibold">Private CV summary</h2>
    {summary ? <>
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{summary}</p>
      <p className="text-muted-foreground text-xs">Selected from your PDF for job recommendations. Check that the excerpts reflect your experience.</p>
      {skills.length > 0 && <div className="space-y-2">
        <h3 className="text-sm font-medium">Skills mentioned in your summary</h3>
        <ul className="flex flex-wrap gap-2">{skills.map(skill =>
          <li key={skill} className="rounded-md bg-muted px-2 py-1 text-sm">{skill}</li>)}</ul>
        <p className="text-sm text-muted-foreground">Open a vacancy to compare these terms and practise with role-specific examples.</p>
      </div>}
      <Button asChild variant="outline"><Link href="/ai-search">Find matching jobs</Link></Button>
    </> : <>
      <p role="status" className="text-muted-foreground text-sm">
        {state === "pending" ? "Preparing your summary. You can still apply while we work."
          : state === "unreadable" ? "We couldn’t identify CV text. Try a PDF with selectable text, or search using your own words."
          : state === "failed" ? "Processing stopped. You can retry without uploading again."
          : "Create a summary from your current CV to find jobs that match your skills."}
      </p>
      <Button variant="outline" disabled={busy} onClick={() => start(async () => {
        if (!await refreshSummary()) toast.error("Please try again later.")
      })}>{busy ? "Reading CV…" : state === "idle" ? "Create summary" : "Retry summary"}</Button>
    </>}
  </section>
}
