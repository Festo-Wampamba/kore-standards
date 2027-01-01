import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import {
  buildPanelIntelligence,
  type PanelEvidenceCard,
} from "../src/features/recruitment/panel/intelligence"

function card(overrides: Partial<PanelEvidenceCard> = {}): PanelEvidenceCard {
  return {
    reviewerId: "reviewer-a",
    reviewerName: "Amina",
    technical: 4,
    communication: 3,
    problemSolving: 4,
    evidence: "Explained a concrete example and the steps taken.",
    recommendation: "discuss",
    ...overrides,
  }
}

test("Phase 8.6 handles an empty panel without inventing evidence", () => {
  const result = buildPanelIntelligence([])

  assert.equal(result.scorecardCount, 0)
  assert.equal(result.reviewerCount, 0)
  assert.equal(result.attribution, "No reviewer scorecards are available yet.")
  assert.deepEqual(result.dimensions.map(dimension => [dimension.average, dimension.spread, dimension.disagreement]), [
    [null, null, "no-evidence"],
    [null, null, "no-evidence"],
    [null, null, "no-evidence"],
  ])
  assert.match(result.followUps[0]?.rationale ?? "", /No panel scorecards are saved/)
})

test("Phase 8.6 keeps a single reviewer's perspective distinct from consensus", () => {
  const result = buildPanelIntelligence([card({ technical: 2, communication: 5, problemSolving: 3 })])

  assert.equal(result.reviewerCount, 1)
  assert.deepEqual(result.reviewerNames, ["Amina"])
  assert.match(result.attribution, /Amina/)
  assert.deepEqual(result.dimensions.map(dimension => [dimension.average, dimension.minimum, dimension.maximum, dimension.spread, dimension.disagreement]), [
    [2, 2, 2, 0, "single-reviewer"],
    [5, 5, 5, 0, "single-reviewer"],
    [3, 3, 3, 0, "single-reviewer"],
  ])
  assert.match(result.followUps[0]?.prompt ?? "", /second independent scorecard/i)
})

test("Phase 8.6 exposes per-dimension spread and explainable disagreement prompts", () => {
  const result = buildPanelIntelligence([
    card({ reviewerId: "reviewer-a", reviewerName: "Amina", technical: 2, communication: 4, problemSolving: 3, recommendation: "advance" }),
    card({ reviewerId: "reviewer-b", reviewerName: "Peter", technical: 5, communication: 3, problemSolving: 3, recommendation: "decline" }),
    card({ reviewerId: "reviewer-c", reviewerName: "Grace", technical: 4, communication: 4, problemSolving: 3, recommendation: "discuss" }),
  ])

  const technical = result.dimensions.find(dimension => dimension.key === "technical")
  assert.ok(technical)
  assert.equal(technical.average, 3.7)
  assert.equal(technical.minimum, 2)
  assert.equal(technical.maximum, 5)
  assert.equal(technical.spread, 3)
  assert.equal(technical.disagreement, "meaningful")
  assert.equal(technical.disagreementLabel, "Meaningful difference")
  assert.match(result.attribution, /Amina, Peter, and Grace/)
  assert.match(result.summary, /Technical 3\.7\/5/)
  assert.ok(result.followUps.some(followUp => /Technical/.test(followUp.prompt) && /3-point spread/.test(followUp.rationale)))
  assert.ok(result.followUps.some(followUp => /recommendation labels/i.test(followUp.prompt)))
})

test("comparison page renders attributed intelligence and the consent-based brief slot without changing workflow state", () => {
  const source = readFileSync(resolve(process.cwd(), "src/app/employer/comparison/page.tsx"), "utf8")
  const intelligence = readFileSync(resolve(process.cwd(), "src/features/recruitment/panel/PanelIntelligence.tsx"), "utf8")

  assert.match(source, /import \{ PanelIntelligence \} from "@\/features\/recruitment\/panel\/PanelIntelligence"/)
  assert.match(source, /<PanelIntelligence cards=\{candidate\.cards\}/)
  assert.match(source, /import \{ InterviewBrief \} from "@\/features\/recruitment\/InterviewBrief"/)
  assert.match(source, /candidate\.cards\.length > 0 && <InterviewBrief jobId=\{comparison\.jobListingId\} candidateId=\{candidate\.userId\}/)
  assert.match(intelligence, /does not rank candidates, make a hiring decision, or change an application stage/)
  assert.match(intelligence, /Human follow-up prompts/)
  assert.doesNotMatch(source, /changeCandidate|hired|denied/)
})
