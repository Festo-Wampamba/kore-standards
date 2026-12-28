"use client"

import { useState } from "react"
import Link from "next/link"
import { SearchIcon, FileTextIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { JobListingBadges } from "@/features/jobListings/components/JobListingBadges"
import type { SearchResult } from "./search"

export function MatchForm({ ready }: { ready: boolean }) {
  const [query, setQuery] = useState("")
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<SearchResult>()
  const [error, setError] = useState("")
  async function search(profile: boolean) {
    setBusy(true)
    setError("")
    setResult(undefined)
    try {
      const response = await fetch("/api/matches", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profile ? { mode: "resume" } : { mode: "search", query }),
      })
      const data = await response.json()
      if (response.ok) setResult(data)
      else setError(data.error)
    } catch {
      setError("Search is temporarily unavailable. Try the job board filters.")
    } finally {
      setBusy(false)
    }
  }
  return <>
    <form className="space-y-4 rounded-xl border bg-card p-5" onSubmit={e => { e.preventDefault(); void search(false) }}>
      <label htmlFor="job-query" className="font-medium">What are you looking for?</label>
      <Textarea id="job-query" value={query} onChange={e => setQuery(e.target.value)}
        required minLength={2} maxLength={600} disabled={busy} className="min-h-28"
        placeholder="A hybrid accounting role in Kampala paying at least UGX 2,000,000 per month" />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={busy || query.trim().length < 2}><SearchIcon />Search jobs</Button>
        {ready ? <Button type="button" variant="outline" disabled={busy} onClick={() => search(true)}>
          <FileTextIcon />Match my CV
        </Button> : <Link href="/user-settings/resume" className="text-sm underline">Set up CV matching</Link>}
      </div>
      <p className="text-muted-foreground text-xs">Processed on KORE’s server. CV matching skips jobs you’ve already applied for.</p>
    </form>
    <section aria-live="polite" aria-busy={busy} className="space-y-4">
      {busy && <p>Finding relevant vacancies…</p>}
      {error && <p role="alert">{error}</p>}
      {result && <>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">{result.profile ? "Recommended for you" : "Search results"}</h2>
          <p className="text-muted-foreground text-sm">{result.semantic ? "Ranked by meaning and keywords" : "Model unavailable · using keywords"} · Up to 12 results</p>
        </div>
        {!result.matches.length && <p>No close matches. Try fewer requirements or <Link className="underline" href="/">browse all jobs</Link>.</p>}
        {result.matches.map(({ job, reasons, explanation }) => <Link href={`/job-listings/${job.id}`} key={job.id}
          className="block space-y-3 rounded-xl border bg-card p-5 hover:border-primary">
          <div><h3 className="text-lg font-semibold">{job.title}</h3><p className="text-sm">{job.employer}</p></div>
          <div className="flex flex-wrap gap-2"><JobListingBadges jobListing={job} /></div>
          <div className="space-y-1" aria-label="Why this match">
            <p className="text-sm font-medium">Why this match</p>
            <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
              {reasons.slice(0, 4).map(reason => <li key={reason}>{reason}</li>)}
            </ul>
            {explanation?.matchedTitleTerms.length || explanation?.matchedTerms.length || explanation?.relatedTerms.length
              ? <p className="text-muted-foreground text-xs">Based on the vacancy wording and the skills or preferences you entered.</p>
              : null}
          </div>
        </Link>)}
        {result.matches.length > 0 && <p className="text-muted-foreground text-xs">
          These are relevance suggestions for exploring published vacancies, not a hiring decision.
        </p>}
      </>}
    </section>
  </>
}
