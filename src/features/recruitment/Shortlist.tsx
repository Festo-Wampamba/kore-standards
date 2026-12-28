"use client"

import { useId, useMemo, useState, type ReactNode } from "react"
import { Input } from "@/components/ui/input"
import type { ApplicationStage } from "@/drizzle/schema"

export type ShortlistItem = {
  id: string
  name: string
  skills: string[]
  stage: ApplicationStage
  rating: number | null
  scheduled: boolean
  content: ReactNode
}

type StageFilter = "all" | ApplicationStage | "scheduled"
type SortOrder = "latest" | "rating" | "name"

const stageLabels: Record<ApplicationStage, string> = {
  applied: "Applied",
  interested: "Introduced",
  interviewed: "Interviewed",
  denied: "Not selected",
  hired: "Hired",
}

const selectClassName =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"

function stageLabel(stage: StageFilter) {
  return stage === "all" ? "All stages" : stage === "scheduled" ? "Scheduled interview" : stageLabels[stage]
}

export function Shortlist({ items }: { items: ShortlistItem[] }) {
  const id = useId()
  const [query, setQuery] = useState("")
  const [stage, setStage] = useState<StageFilter>("all")
  const [sortOrder, setSortOrder] = useState<SortOrder>("latest")

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    const matches = items.filter(item => {
      const matchesQuery = [item.name, ...item.skills].some(term => term.toLocaleLowerCase().includes(normalizedQuery))
      const matchesStage = stage === "all"
        || (stage === "scheduled" ? item.scheduled : item.stage === stage)
      return matchesQuery && matchesStage
    })

    if (sortOrder === "name") return matches.sort((a,b) => a.name.localeCompare(b.name, "en-UG", { sensitivity: "base" }))
    if (sortOrder === "rating") return matches.sort((a,b) => (b.rating ?? -1) - (a.rating ?? -1))
    return matches
  }, [items, query, stage, sortOrder])

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-5">
      <div className="space-y-1">
        <h2 id={`${id}-title`} className="text-xl font-semibold">KORE shortlist</h2>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {visibleItems.length} of {items.length} {items.length === 1 ? "candidate" : "candidates"} shown
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,13rem)_minmax(10rem,13rem)]" role="group" aria-label="Shortlist filters">
        <div className="space-y-2">
          <label htmlFor={`${id}-search`} className="text-sm font-medium">Name or cover letter skill</label>
          <Input
            id={`${id}-search`}
            type="search"
            value={query}
            onChange={event => setQuery(event.target.value)}
            placeholder="Search names or skills, e.g. Excel"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-stage`} className="text-sm font-medium">Stage</label>
          <select
            id={`${id}-stage`}
            className={selectClassName}
            value={stage}
            onChange={event => setStage(event.target.value as StageFilter)}
          >
            <option value="all">All stages</option>
            {(Object.keys(stageLabels) as ApplicationStage[]).map(value => <option key={value} value={value}>{stageLabel(value)}</option>)}
            <option value="scheduled">Scheduled interview</option>
          </select>
        </div>
        <div className="space-y-2">
          <label htmlFor={`${id}-order`} className="text-sm font-medium">Order by</label>
          <select
            id={`${id}-order`}
            className={selectClassName}
            value={sortOrder}
            onChange={event => setSortOrder(event.target.value as SortOrder)}
          >
            <option value="latest">Latest introduction</option>
            <option value="rating">Rating</option>
            <option value="name">Name</option>
          </select>
        </div>
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-xl border border-dashed p-8 text-center">
          <p className="font-medium">{items.length === 0 ? "No candidates yet" : "No candidates match these filters"}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {items.length === 0 ? "Candidates appear here after KORE introduces them." : "Try another name or stage."}
          </p>
        </div>
      ) : (
        <ul className="space-y-4" aria-label="Shortlisted candidates">
          {visibleItems.map(item => <li key={item.id}>{item.content}</li>)}
        </ul>
      )}
    </section>
  )
}
