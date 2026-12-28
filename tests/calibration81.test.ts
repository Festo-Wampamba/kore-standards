import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { calibrate } from "../scripts/check-vetting"
import { scoreCard } from "../src/features/vetting/validation"

const fixturePath = resolve(process.cwd(), "tests/fixtures/uganda-calibration-kore-practical-v2.json")
const fixture = JSON.parse(readFileSync(fixturePath, "utf8")) as {
  roleVersion: string
  cases: Array<{ first: number[]; second: number[]; panelAdvance: boolean }>
}

test("Phase 8.1 calibrates the Uganda pilot rubric with paired synthetic ratings", () => {
  const result = calibrate(fixture)

  assert.equal(result.roleVersion, "kore-practical-v2")
  assert.equal(result.count, 12)
  assert.equal(result.panelAdvances, 6)
  assert.deepEqual(result.meanAbsolutePointGap, [1 / 3, 3 / 4, 1 / 3])
  assert.deepEqual(result.thresholds, [
    {
      percent: 80,
      reviewerDisagreements: 4,
      firstBelowDespitePanelAdvance: 1,
      firstAboveOrEqualDespitePanelHold: 4,
      secondBelowDespitePanelAdvance: 3,
      secondAboveOrEqualDespitePanelHold: 2,
    },
    {
      percent: 85,
      reviewerDisagreements: 3,
      firstBelowDespitePanelAdvance: 4,
      firstAboveOrEqualDespitePanelHold: 3,
      secondBelowDespitePanelAdvance: 6,
      secondAboveOrEqualDespitePanelHold: 2,
    },
  ])
})

test("the three-criterion score has discrete effective pilot cutoffs", () => {
  const score = (points: number[]) => scoreCard(points.map(points => ({ points, evidence: "synthetic" })))

  // With 12 possible points, 80% first becomes attainable at 10 points (83%),
  // while 85% first becomes attainable at 11 points (92%).
  assert.deepEqual(
    [9, 10, 11, 12].map(total => score([total - 8, 4, 4])),
    [
      { score: 75, meets80: false, meets85: false },
      { score: 83, meets80: true, meets85: false },
      { score: 92, meets80: true, meets85: true },
      { score: 100, meets80: true, meets85: true },
    ],
  )
})

test("fixture stays anonymized and represents two simulated raters per panel case", () => {
  assert.equal(Object.keys(fixture).sort().join(","), "cases,roleVersion")
  assert.ok(fixture.cases.length >= 10)
  for (const row of fixture.cases) {
    assert.equal(row.first.length, 3)
    assert.equal(row.second.length, 3)
    assert.ok(row.first.every(point => Number.isInteger(point) && point >= 0 && point <= 4))
    assert.ok(row.second.every(point => Number.isInteger(point) && point >= 0 && point <= 4))
    assert.equal(typeof row.panelAdvance, "boolean")
  }
})

test("debrief distinguishes threshold splits, shared panel differences and large criterion gaps", () => {
  const { criteria, discussion } = calibrate(fixture)
  assert.deepEqual(criteria.map(row => row.exactAgreements), [8, 3, 8])
  assert.deepEqual(discussion.find(row => row.caseNumber === 5),
    { caseNumber: 5, splitAt: [80], bothDifferFromPanelAt: [85] })
  assert.deepEqual(discussion.find(row => row.caseNumber === 11),
    { caseNumber: 11, splitAt: [80, 85], bothDifferFromPanelAt: [] })
  const balanced = calibrate({ roleVersion: "test", cases: [
    { first: [4, 1, 3], second: [1, 4, 3], panelAdvance: false },
  ] })
  assert.deepEqual(balanced.discussion, [])
  assert.deepEqual(balanced.criteria.map(row => row.twoPointGapCases), [[1], [1], []])
})
