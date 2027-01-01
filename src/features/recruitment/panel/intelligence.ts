import type { PanelCard } from "./data"
import type { PanelRecommendation } from "./schema"

export const panelDimensions = [
  { key: "technical", label: "Technical" },
  { key: "communication", label: "Communication" },
  { key: "problemSolving", label: "Problem solving" },
] as const

export type PanelDimensionKey = (typeof panelDimensions)[number]["key"]

export type PanelEvidenceCard = Pick<
  PanelCard,
  | "reviewerId"
  | "reviewerName"
  | "technical"
  | "communication"
  | "problemSolving"
  | "evidence"
  | "recommendation"
>

export type Disagreement = "no-evidence" | "single-reviewer" | "aligned" | "minor" | "meaningful"

export type PanelDimensionInsight = {
  key: PanelDimensionKey
  label: string
  count: number
  scores: number[]
  average: number | null
  minimum: number | null
  maximum: number | null
  spread: number | null
  disagreement: Disagreement
  disagreementLabel: string
}

export type PanelFollowUp = {
  prompt: string
  rationale: string
}

export type PanelIntelligence = {
  reviewerCount: number
  reviewerNames: string[]
  attribution: string
  scorecardCount: number
  recommendationCounts: Record<PanelRecommendation, number>
  dimensions: PanelDimensionInsight[]
  summary: string
  followUps: PanelFollowUp[]
}

const recommendationLabels: Record<PanelRecommendation, string> = {
  advance: "Advance",
  discuss: "Discuss",
  decline: "Do not advance",
}

function round(value: number) {
  return Number(value.toFixed(1))
}

function reviewerLabel(card: PanelEvidenceCard, index: number) {
  const name = card.reviewerName?.trim()
  return name || `Panel reviewer ${index + 1}`
}

function uniqueReviewers(cards: ReadonlyArray<PanelEvidenceCard>) {
  const reviewers = new Map<string, string>()
  cards.forEach((card, index) => {
    if (!reviewers.has(card.reviewerId)) reviewers.set(card.reviewerId, reviewerLabel(card, index))
  })
  return [...reviewers.values()]
}

function listNames(names: ReadonlyArray<string>) {
  if (names.length === 0) return "no reviewers"
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(", ")}, and ${names[names.length - 1]}`
}

function disagreementFor(count: number, spread: number | null): Disagreement {
  if (count === 0 || spread == null) return "no-evidence"
  if (count === 1) return "single-reviewer"
  if (spread === 0) return "aligned"
  if (spread === 1) return "minor"
  return "meaningful"
}

function disagreementLabel(value: Disagreement) {
  switch (value) {
    case "no-evidence": return "No evidence"
    case "single-reviewer": return "Single reviewer"
    case "aligned": return "Aligned scores"
    case "minor": return "Small difference"
    case "meaningful": return "Meaningful difference"
  }
}

function dimensionInsight(
  cards: ReadonlyArray<PanelEvidenceCard>,
  key: PanelDimensionKey,
  label: string,
): PanelDimensionInsight {
  const scores = cards.map(card => card[key])
  const minimum = scores.length ? Math.min(...scores) : null
  const maximum = scores.length ? Math.max(...scores) : null
  const spread = minimum == null || maximum == null ? null : maximum - minimum
  const disagreement = disagreementFor(scores.length, spread)
  return {
    key,
    label,
    count: scores.length,
    scores,
    average: scores.length ? round(scores.reduce((total, score) => total + score, 0) / scores.length) : null,
    minimum,
    maximum,
    spread,
    disagreement,
    disagreementLabel: disagreementLabel(disagreement),
  }
}

function recommendationCounts(cards: ReadonlyArray<PanelEvidenceCard>) {
  const counts: Record<PanelRecommendation, number> = { advance: 0, discuss: 0, decline: 0 }
  for (const card of cards) counts[card.recommendation] += 1
  return counts
}

function recommendationSummary(counts: Record<PanelRecommendation, number>) {
  return (Object.keys(recommendationLabels) as PanelRecommendation[])
    .filter(value => counts[value] > 0)
    .map(value => `${recommendationLabels[value]} ${counts[value]}`)
    .join(", ")
}

function scoreSummary(dimensions: ReadonlyArray<PanelDimensionInsight>) {
  return dimensions
    .map(dimension => {
      if (dimension.average == null || dimension.minimum == null || dimension.maximum == null || dimension.spread == null) {
        return `${dimension.label}: no score`
      }
      return `${dimension.label} ${dimension.average}/5 (range ${dimension.minimum}–${dimension.maximum}, ${dimension.spread}-point spread)`
    })
    .join(" · ")
}

function buildFollowUps(
  cards: ReadonlyArray<PanelEvidenceCard>,
  dimensions: ReadonlyArray<PanelDimensionInsight>,
  counts: Record<PanelRecommendation, number>,
): PanelFollowUp[] {
  if (cards.length === 0) {
    return [{
      prompt: "Collect an independently written scorecard before interpreting competency patterns.",
      rationale: "No panel scorecards are saved, so there is no attributed competency evidence to compare yet.",
    }]
  }

  if (cards.length === 1) {
    const reviewer = reviewerLabel(cards[0], 0)
    return [{
      prompt: "Seek a second independent scorecard before treating these scores as panel consensus.",
      rationale: `${reviewer} supplied the only scorecard. One perspective cannot show reviewer agreement or disagreement.`,
    }]
  }

  const followUps: PanelFollowUp[] = []
  const meaningful = dimensions.filter(dimension => dimension.disagreement === "meaningful")
  for (const dimension of meaningful.slice(0, 2)) {
    followUps.push({
      prompt: `Ask each reviewer to cite one observable interview example for ${dimension.label} before reconciling the scores.`,
      rationale: `${dimension.label} spans ${dimension.minimum}–${dimension.maximum} across ${dimension.count} scorecards, a ${dimension.spread}-point spread.`,
    })
  }

  const recommendationValues = (Object.keys(counts) as PanelRecommendation[]).filter(value => counts[value] > 0)
  if (recommendationValues.length > 1) {
    followUps.push({
      prompt: "Which examples led reviewers to choose different recommendation labels?",
      rationale: `The recorded recommendations differ (${recommendationSummary(counts)}). Labels alone do not explain the underlying evidence.`,
    })
  }

  if (!followUps.length) {
    const maximumSpread = Math.max(...dimensions.map(dimension => dimension.spread ?? 0))
    followUps.push({
      prompt: "Use one role-specific human follow-up question to confirm the shared pattern and record the answer with its reviewer.",
      rationale: maximumSpread === 0
        ? "All reviewers gave the same score in each competency, so the saved pattern is aligned but still needs role-specific context."
        : "Reviewer scores differ by no more than one point in each competency. A concrete example can add context without turning the summary into a decision.",
    })
  }

  return followUps
}

/**
 * Build a transparent, local view of scorecard evidence. This is intentionally
 * a pure calculation over already-authorized panel cards: it does not persist,
 * call a model, rank candidates, or change an application stage.
 */
export function buildPanelIntelligence(cards: ReadonlyArray<PanelEvidenceCard>): PanelIntelligence {
  const reviewers = uniqueReviewers(cards)
  const counts = recommendationCounts(cards)
  const dimensions = panelDimensions.map(dimension => dimensionInsight(cards, dimension.key, dimension.label))
  const attribution = cards.length
    ? `Based on scorecards from ${listNames(reviewers)}.`
    : "No reviewer scorecards are available yet."
  const summary = cards.length
    ? `${scoreSummary(dimensions)}. Recorded recommendations: ${recommendationSummary(counts) || "none"}.`
    : "No panel evidence has been saved for this candidate."

  return {
    reviewerCount: reviewers.length,
    reviewerNames: reviewers,
    attribution,
    scorecardCount: cards.length,
    recommendationCounts: counts,
    dimensions,
    summary,
    followUps: buildFollowUps(cards, dimensions, counts),
  }
}
