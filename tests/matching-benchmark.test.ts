import assert from "node:assert/strict"
import test from "node:test"
import { rankJobs, type RankedJob } from "../src/features/matching/rank"
import { ugRelevanceQueries, ugVacancies, type RelevanceQuery } from "./fixtures/ug-vacancy-relevance"

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "at", "for", "from", "in", "is", "of", "on", "or", "the", "to", "with",
])

function tokens(value: string): string[] {
  return value.toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/)
    .filter(token => token.length > 1 && !STOP_WORDS.has(token))
}

/**
 * A deliberately reproducible bag-of-words baseline: it has no salary,
 * location, arrangement, or experience interpretation. It represents the
 * keyword search that the matching ranker is intended to improve on.
 */
function keywordBaseline(query: string): RankedJob[] {
  const queryTokens = [...new Set(tokens(query))]
  return ugVacancies.map((job, index) => {
    const titleTokens = new Set(tokens(job.title))
    const jobTokens = new Set(tokens([
      job.title,
      job.description,
      job.city,
      job.district,
      job.type,
      job.experienceLevel,
      job.locationRequirement,
      job.wageInterval,
    ].filter(Boolean).join(" ")))
    const titleMatches = queryTokens.filter(token => titleTokens.has(token))
    const allMatches = queryTokens.filter(token => jobTokens.has(token))
    const score = (allMatches.length + titleMatches.length * 0.5) / Math.max(1, queryTokens.length)
    return { id: job.id, score, reasons: allMatches.length ? [`Keyword matches ${allMatches.slice(0, 3).join(", ")}`] : [], index }
  }).filter(row => row.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ id, score, reasons }) => ({ id, score, reasons }))
}

type Metrics = {
  queries: number
  top1: number
  recallAt5: number
  mrr: number
  empty: number
}

function evaluate(run: (query: RelevanceQuery) => RankedJob[]): Metrics {
  let top1 = 0
  let recallAt5 = 0
  let reciprocalRank = 0
  let empty = 0
  for (const query of ugRelevanceQueries) {
    const results = run(query)
    if (!results.length) empty++
    if (query.expected.includes(results[0]?.id ?? "")) top1++
    const rank = results.findIndex(result => query.expected.includes(result.id))
    if (rank >= 0) {
      reciprocalRank += 1 / (rank + 1)
      if (rank < 5) recallAt5++
    }
  }
  return {
    queries: ugRelevanceQueries.length,
    top1: top1 / ugRelevanceQueries.length,
    recallAt5: recallAt5 / ugRelevanceQueries.length,
    mrr: reciprocalRank / ugRelevanceQueries.length,
    empty,
  }
}

function line(label: string, metrics: Metrics) {
  return `${label}: top1=${(metrics.top1 * 100).toFixed(1)}% recall@5=${(metrics.recallAt5 * 100).toFixed(1)}% MRR=${metrics.mrr.toFixed(3)} empty=${metrics.empty}/${metrics.queries}`
}

test("UG vacancy relevance benchmark is reproducible and beats keyword baseline", () => {
  const baseline = evaluate(query => keywordBaseline(query.query))
  const ranker = evaluate(query => rankJobs(query.query, ugVacancies))
  console.log(`[matching-benchmark] sample=${ugVacancies.length} ${line("keyword", baseline)}`)
  console.log(`[matching-benchmark] sample=${ugVacancies.length} ${line("KORE ranker", ranker)} deltaTop1=${((ranker.top1 - baseline.top1) * 100).toFixed(1)}pp`)

  assert.equal(ranker.empty, 0, line("KORE ranker", ranker))
  assert.ok(ranker.top1 >= 0.9, line("KORE ranker", ranker))
  assert.ok(ranker.recallAt5 >= 0.95, line("KORE ranker", ranker))
  assert.ok(ranker.mrr >= baseline.mrr, `${line("keyword", baseline)} vs ${line("KORE ranker", ranker)}`)
  assert.ok(ranker.top1 > baseline.top1, `${line("keyword", baseline)} vs ${line("KORE ranker", ranker)}`)

  for (const query of ugRelevanceQueries) {
    const results = rankJobs(query.query, ugVacancies)
    assert.ok(results.every(result => result.score >= 0 && result.score <= 1), query.name)
    assert.ok(results.slice(0, 5).some(result => query.expected.includes(result.id)), query.name)
    assert.ok(results[0]?.explanation, `${query.name} should provide match evidence`)
  }
})
