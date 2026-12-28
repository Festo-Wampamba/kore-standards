// Run offline on anonymized, independently double-scored cases for one role version.
import { readFileSync } from "node:fs"
import { z } from "zod"
import { scoreCard } from "../src/features/vetting/validation"

const ratings = z.array(z.number().int().min(0).max(4)).length(3)
const pilot = z.strictObject({
  roleVersion: z.string().trim().min(1),
  cases: z.array(z.strictObject({
    first: ratings, second: ratings, panelAdvance: z.boolean(),
  })).min(1),
})

export function calibrate(input: unknown) {
  const { cases, roleVersion } = pilot.parse(input)
  const score = (points: number[]) => scoreCard(points.map(points => ({points, evidence:""}))).score
  const gaps = [0,0,0]
  const thresholds = [80,85].map(percent => ({percent, reviewerDisagreements:0,
    firstBelowDespitePanelAdvance:0, firstAboveOrEqualDespitePanelHold:0,
    secondBelowDespitePanelAdvance:0, secondAboveOrEqualDespitePanelHold:0}))
  for (const {first,second,panelAdvance} of cases) {
    first.forEach((value,i) => gaps[i] += Math.abs(value-second[i]))
    const a = score(first), b = score(second)
    for (const row of thresholds) {
      if ((a >= row.percent) !== (b >= row.percent)) row.reviewerDisagreements++
      if (b < row.percent && panelAdvance) row.secondBelowDespitePanelAdvance++
      if (b >= row.percent && !panelAdvance) row.secondAboveOrEqualDespitePanelHold++
      if (a < row.percent && panelAdvance) row.firstBelowDespitePanelAdvance++
      if (a >= row.percent && !panelAdvance) row.firstAboveOrEqualDespitePanelHold++
    }
  }
  return {roleVersion, count:cases.length, panelAdvances:cases.filter(c => c.panelAdvance).length, meanAbsolutePointGap:gaps.map(n=>n/cases.length), thresholds}
}

if (process.argv[1]?.endsWith("/check-vetting.ts")) {
  try {
    console.log(JSON.stringify(calibrate(JSON.parse(readFileSync(0,"utf8"))),null,2))
  } catch {
    console.error("Invalid pilot input. See the Phase 4 format in README.md.")
    process.exitCode = 1
  }
}
