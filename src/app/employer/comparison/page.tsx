import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"
import { z } from "zod"
import { actor } from "@/features/recruitment/access"
import { comparisonVacancies, loadComparison, type PanelCandidate } from "@/features/recruitment/panel/data"
import { PanelCardForm } from "@/features/recruitment/panel/PanelCardForm"
import { PanelIntelligence } from "@/features/recruitment/panel/PanelIntelligence"
import { InterviewBrief } from "@/features/recruitment/InterviewBrief"
import { PanelDecision } from "@/features/recruitment/PanelDecision"

type Props = {
  searchParams: Promise<{ jobId?: string | string[] | undefined }>
}

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? ""
}

const recommendationLabels = {
  advance: "Advance",
  discuss: "Discuss",
  decline: "Do not advance",
} as const

function scoreSummary(candidate: PanelCandidate) {
  if (!candidate.cards.length) return null
  const total = candidate.cards.reduce((sum, card) =>
    sum + card.technical + card.communication + card.problemSolving, 0)
  return {
    average: (total / (candidate.cards.length * 3)).toFixed(1),
    recommendations: candidate.cards.reduce<Record<string, number>>((counts, card) => {
      counts[card.recommendation] = (counts[card.recommendation] ?? 0) + 1
      return counts
    }, {}),
  }
}

function eat(value: Date) {
  return value.toLocaleString("en-UG", {
    timeZone: "Africa/Kampala",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " EAT"
}

export default function EmployerComparisonPage(props: Props) {
  return <Suspense fallback={<main className="p-6 text-sm text-muted-foreground">Loading candidate comparison…</main>}>
    <ComparisonPage {...props} />
  </Suspense>
}

async function ComparisonPage({ searchParams }: Props) {
  const a = await actor()
  if (!a?.orgId) redirect("/organization/select")
  if (!a.rate && !a.stage) notFound()

  const jobId = first((await searchParams).jobId)
  if (!jobId) {
    const vacancies = await comparisonVacancies(a)
    return <main className="mx-auto w-full max-w-5xl space-y-5 p-4 sm:p-8">
      <Link className="text-sm underline" href="/employer/talent">← Talent discovery</Link>
      <h1 className="text-3xl font-semibold tracking-tight">Candidate comparison</h1>
      {vacancies.length ? <section className="space-y-3" aria-labelledby="comparison-vacancies">
        <h2 id="comparison-vacancies" className="text-lg font-semibold">Choose an approved vacancy</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {vacancies.map(vacancy => <li key={vacancy.jobListingId} className="rounded-xl border p-4">
            <Link className="font-medium underline" href={`/employer/comparison?jobId=${encodeURIComponent(vacancy.jobListingId)}`}>{vacancy.title}</Link>
            <p className="mt-1 text-sm text-muted-foreground">Compare introduced candidates for this vacancy only.</p>
          </li>)}
        </ul>
      </section> : <p className="rounded-xl border border-dashed p-6 text-sm text-muted-foreground">
        No approved vacancies are available for comparison. This dashboard is always scoped to one vacancy.
      </p>}
    </main>
  }
  if (!z.uuid().safeParse(jobId).success) notFound()

  const comparison = await loadComparison(a, jobId)
  if (!comparison) notFound()

  return <main className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
    <header className="space-y-3">
      <Link className="text-sm underline" href={`/employer/job-listings/${comparison.jobListingId}`}>← Vacancy</Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{comparison.organizationName} · Hiring panel</p>
          <h1 className="text-3xl font-semibold tracking-tight">{comparison.title}</h1>
        </div>
        <Link className="rounded-md border px-3 py-2 text-sm font-medium" href="/employer/talent">Talent discovery</Link>
      </div>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        Compare scorecards and review the evidence together. A recommendation never changes an application stage. Only a hiring manager can confirm a final decision.
      </p>
    </header>

    {comparison.candidates.length === 0 ? <div className="rounded-xl border border-dashed p-8 text-center">
      <h2 className="font-medium">No introduced candidates for this vacancy</h2>
      <p className="mt-1 text-sm text-muted-foreground">Candidates appear here only after KORE introduces them to this verified organization.</p>
    </div> : <section className="grid gap-5 lg:grid-cols-2" aria-label="Candidate comparison">
      {comparison.candidates.map(candidate => {
        const summary = scoreSummary(candidate)
        return <article key={candidate.userId} className="min-w-0 space-y-4 rounded-xl border bg-card p-5">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{candidate.name}</h2>
              <p className="text-sm text-muted-foreground">{candidate.stage} · Introduced {eat(candidate.introducedAt)}</p>
            </div>
            {summary && <div className="rounded-lg bg-muted px-3 py-2 text-right text-sm">
              <p className="font-semibold">{summary.average} / 5 average</p>
              <p className="text-xs text-muted-foreground">{candidate.cards.length} reviewer {candidate.cards.length === 1 ? "card" : "cards"}</p>
            </div>}
          </header>

          {summary && <div className="flex flex-wrap gap-2 text-xs" aria-label="Team recommendation summary">
            {Object.entries(recommendationLabels).map(([value, label]) => <span key={value} className="rounded-full border px-3 py-1">
              {label}: {summary.recommendations[value] ?? 0}
            </span>)}
          </div>}

          <PanelIntelligence cards={candidate.cards} headingId={`panel-intelligence-${candidate.userId}`} />

          {candidate.cards.length > 0 && <InterviewBrief jobId={comparison.jobListingId} candidateId={candidate.userId} />}

          {candidate.cards.length > 0 ? <div className="space-y-3">
            <h3 className="font-medium">Collaborative evidence</h3>
            {candidate.cards.map(card => <section key={card.reviewerId} className="space-y-2 rounded-lg border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <p className="font-medium">{card.reviewerName || "Panel reviewer"}</p>
                <p className="text-muted-foreground">Updated {eat(card.updatedAt)}</p>
              </div>
              <dl className="grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-md bg-muted/60 p-2"><dt className="text-xs text-muted-foreground">Technical</dt><dd className="font-semibold">{card.technical}/5</dd></div>
                <div className="rounded-md bg-muted/60 p-2"><dt className="text-xs text-muted-foreground">Communication</dt><dd className="font-semibold">{card.communication}/5</dd></div>
                <div className="rounded-md bg-muted/60 p-2"><dt className="text-xs text-muted-foreground">Problem solving</dt><dd className="font-semibold">{card.problemSolving}/5</dd></div>
              </dl>
              <p className="text-sm"><span className="font-medium">Recommendation:</span> {recommendationLabels[card.recommendation]}</p>
              <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{card.evidence}</p>
            </section>)}
          </div> : <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">No independent panel cards have been saved yet.</p>}

          {a.stage && candidate.stage === "interviewed" && <PanelDecision jobId={jobId} candidateId={candidate.userId}
            version={candidate.version} recommendations={candidate.cards.map(card => card.recommendation)} />}

          {candidate.canWrite ? <PanelCardForm jobListingId={comparison.jobListingId} userId={candidate.userId}
            initial={candidate.cards.find(card => card.reviewerId === a.userId)} />
            : a.rate && <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
              You can add your scorecard after the Kampala interview begins or after the interview is marked complete.
            </p>}
        </article>
      })}
    </section>}
  </main>
}
