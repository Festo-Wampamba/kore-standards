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
  discovery?: {
    pools: string[]
    available: boolean
    vacancy: string
    title: string
    district: string | null
    verified: boolean
    recommended: boolean
    directCount: number
    introduced: number
    appointment: number | null
    needsChange: boolean
  }
  content: ReactNode
}

type StageFilter = "all" | ApplicationStage | "scheduled"
type SortOrder = "recommended" | "appointment" | "latest" | "rating" | "name"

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
  const discovery = items.some(item => item.discovery)
  const [sortOrder, setSortOrder] = useState<SortOrder>(discovery ? "recommended" : "latest")
  const [vacancy, setVacancy] = useState("")
  const [focus, setFocus] = useState("all")
  const [selectedPool,setPool] = useState("")
  const pools = [...new Set(items.flatMap(item => item.discovery?.pools ?? []))].sort()
  const pool = pools.includes(selectedPool) ? selectedPool : ""
  const roles = new Map(items.flatMap(item => item.discovery
    ? [[item.discovery.vacancy, item.discovery.title] as const] : []))

  const visibleItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase()
    const matches = items.filter(item => {
      const d = item.discovery
      if (pool && !d?.pools.includes(pool)) return false
      if (focus === "available" && !d?.available) return false
      if (vacancy && d?.vacancy !== vacancy) return false
      if ((focus === "verified" && !d?.verified) || (focus === "recommended" && !d?.recommended)
        || (focus === "change" && !d?.needsChange)) return false
      const matchesQuery = [item.name, d?.title ?? "", d?.district ?? "", ...item.skills].some(term => term.toLocaleLowerCase().includes(normalizedQuery))
      const matchesStage = stage === "all"
        || (stage === "scheduled" ? item.scheduled : item.stage === stage)
      return matchesQuery && matchesStage
    })

    if (sortOrder === "name") return matches.sort((a,b) => a.name.localeCompare(b.name, "en-UG", { sensitivity: "base" }))
    if (sortOrder === "rating") return matches.sort((a,b) => (b.rating ?? -1) - (a.rating ?? -1))
    if (sortOrder === "recommended") return matches.sort((a,b) =>
      Number(b.discovery?.recommended) - Number(a.discovery?.recommended) ||
      (b.discovery?.directCount ?? 0) - (a.discovery?.directCount ?? 0))
    if (sortOrder === "appointment") return matches.sort((a,b) =>
      (a.discovery?.appointment ?? Infinity) - (b.discovery?.appointment ?? Infinity))
    if (discovery) return matches.sort((a,b) => (b.discovery?.introduced ?? 0) - (a.discovery?.introduced ?? 0))
    return matches
  }, [items, query, stage, sortOrder, vacancy, focus, discovery, pool])

  return (
    <section aria-labelledby={`${id}-title`} className="space-y-5">
      <div className="space-y-1">
        <h2 id={`${id}-title`} className="text-xl font-semibold">{discovery ? "Talent profiles" : "KORE shortlist"}</h2>
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {visibleItems.length} of {items.length} {discovery ? (items.length === 1 ? "introduction" : "introductions") : (items.length === 1 ? "candidate" : "candidates")} shown
        </p>
      </div>

      <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="Shortlist filters">
        <div className="space-y-2">
          <label htmlFor={`${id}-search`} className="text-sm font-medium">{discovery ? "Name, skill, vacancy or district" : "Name or cover letter skill"}</label>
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
            {discovery && <option value="recommended">Recommended first</option>}
            {discovery && <option value="appointment">Interview date</option>}
            <option value="latest">Latest introduction</option>
            <option value="rating">Rating</option>
            <option value="name">Name</option>
          </select>
        </div>
        {discovery && <>
          <label className="min-w-0 space-y-2 text-sm font-medium">
            <span className="block">Vacancy</span>
            <select className={selectClassName} value={vacancy} onChange={e => setVacancy(e.target.value)}>
              <option value="">All vacancies</option>
              {[...roles].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0 space-y-2 text-sm font-medium">
            <span className="block">Show profiles</span>
            <select className={selectClassName} value={focus} onChange={e => setFocus(e.target.value)}>
              <option value="all">All introductions</option>
              <option value="verified">Review verified</option>
              <option value="recommended">Recommended</option>
              <option value="available">Availability shared</option>
              <option value="change">Time change requested</option>
            </select>
          </label>
          <label className="min-w-0 space-y-2 text-sm font-medium">
            <span className="block">Talent pool</span>
            <select className={selectClassName} value={pool} onChange={e => setPool(e.target.value)}>
              <option value="">All pools and unsaved profiles</option>
              {pools.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </label>
          <button type="button" className="self-end py-2 text-sm underline" onClick={() => {
            setPool(""); setFocus("all"); setQuery(""); setStage("all"); setVacancy(""); setSortOrder("recommended")
          }}>Reset filters</button>
        </>}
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
