"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import type { EvidenceGuide } from "./evidence"

export function EvidenceButton({ identity }: {
  identity: { jobId: string; candidateId: string; attemptId: string; revision: number }
}) {
  const [guide, setGuide] = useState<EvidenceGuide>()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)
  async function prepare() {
    setPending(true)
    setError(false)
    try {
      const response = await fetch("/api/interviews", { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "prepare", ...identity }) })
      if (!response.ok) throw new Error()
      setGuide(await response.json())
    } catch {
      setError(true)
    } finally { setPending(false) }
  }
  return <section className="space-y-3 rounded-lg border p-4">
    <h4 className="font-semibold">Live interview guide</h4>
    <p>Use suggested passages to check the full answers below. Verify each example with the candidate before rating it.</p>
    {!guide && <Button variant="outline" disabled={pending} onClick={prepare} type="button">
      {pending ? "Finding passages…" : "Find passages to discuss"}
    </Button>}
    {error && <p role="alert">Could not load the guide. Refresh to check the latest submission.</p>}
    {guide && <div className="space-y-3" role="status">
      <p className="text-muted-foreground">{guide.method} · For reviewer preparation only</p>
      {guide.passages.map(({ criterion, excerpt, probe }) => <div key={criterion}>
        <strong>{criterion}</strong>
        {excerpt ? <blockquote className="my-2 break-words border-l-2 pl-3">{excerpt}</blockquote>
          : <p>No passage selected. Check the full response.</p>}
        <p>{probe}</p>
      </div>)}
    </div>}
  </section>
}
