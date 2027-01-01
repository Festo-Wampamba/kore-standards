import {
  buildPanelIntelligence,
  type PanelDimensionInsight,
  type PanelEvidenceCard,
} from "./intelligence"

type Props = {
  cards: ReadonlyArray<PanelEvidenceCard>
  headingId: string
}

function disagreementTone(dimension: PanelDimensionInsight) {
  switch (dimension.disagreement) {
    case "meaningful": return "border-amber-500/50 text-amber-700 dark:text-amber-300"
    case "minor": return "border-amber-500/30 text-amber-700 dark:text-amber-300"
    case "aligned": return "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
    default: return "border-muted text-muted-foreground"
  }
}

function scoreRange(dimension: PanelDimensionInsight) {
  if (dimension.minimum == null || dimension.maximum == null || dimension.spread == null) {
    return "No scorecard values yet"
  }
  return `Range ${dimension.minimum}–${dimension.maximum} · ${dimension.spread}-point spread`
}

export function PanelIntelligence({ cards, headingId }: Props) {
  const report = buildPanelIntelligence(cards)

  if (!cards.length) return <p className="text-sm text-muted-foreground">Competency insights appear after the first scorecard.</p>
  return <section className="space-y-4 rounded-lg border bg-muted/20 p-4" aria-labelledby={headingId}>
    <div className="space-y-1">
      <h3 id={headingId} className="font-medium">Evidence-based panel view</h3>
      <p className="text-xs leading-5 text-muted-foreground">
        Use this comparison to guide discussion. It does not rank candidates, make a hiring decision, or change an application stage.
      </p>
    </div>

    <section className="space-y-1 rounded-md border bg-background/60 p-3" aria-labelledby={`${headingId}-summary`}>
      <h4 id={`${headingId}-summary`} className="text-sm font-medium">Panel evidence summary</h4>
      <p className="text-xs text-muted-foreground">{report.attribution}</p>
      <details className="text-sm"><summary className="cursor-pointer">Score summary</summary><p className="mt-2 leading-6">{report.summary}</p></details>
    </section>

    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-medium">Competency breakdown</h4>
        <p className="mt-1 text-xs text-muted-foreground">A spread is the difference between the highest and lowest saved score for that competency.</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-3" aria-label="Competency averages and reviewer disagreement">
        {report.dimensions.map(dimension => <div key={dimension.key} className="space-y-2 rounded-md border bg-background/60 p-3">
          <dt className="text-sm font-medium">{dimension.label}</dt>
          <dd className="text-lg font-semibold">
            {dimension.average == null ? "—" : `${dimension.average.toFixed(1)} / 5`}
            <span className="ms-1 text-xs font-normal text-muted-foreground">average</span>
          </dd>
          {dimension.average != null && <meter
            className="h-2 w-full accent-primary"
            min="0"
            max="5"
            value={dimension.average}
            aria-label={`${dimension.label}: ${dimension.average.toFixed(1)} out of 5 average`}
          />}
          <p className="text-xs text-muted-foreground">{scoreRange(dimension)}</p>
          <span className={`inline-flex rounded-full border px-2 py-1 text-xs ${disagreementTone(dimension)}`}>
            {dimension.disagreementLabel}
          </span>
        </div>)}
      </dl>
    </div>

    <div className="space-y-2" aria-labelledby={`${headingId}-follow-ups`}>
      <div>
        <h4 id={`${headingId}-follow-ups`} className="text-sm font-medium">Human follow-up prompts</h4>
        <p className="mt-1 text-xs text-muted-foreground">Ask reviewers for specific examples to clarify their scores.</p>
      </div>
      <ul className="space-y-2">
        {report.followUps.map((followUp, index) => <li key={`${headingId}-follow-up-${index}`} className="rounded-md border bg-background/60 p-3 text-sm">
          <p>{followUp.prompt}</p>
          <p className="mt-1 text-xs leading-5 text-muted-foreground"><span className="font-medium">Reason ·</span> {followUp.rationale}</p>
        </li>)}
      </ul>
    </div>
  </section>
}
