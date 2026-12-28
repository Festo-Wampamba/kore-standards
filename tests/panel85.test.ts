import assert from "node:assert/strict"
import test from "node:test"
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { panelCardFormSchema, panelCardSchema } from "../src/features/recruitment/panel/schema"

test("Phase 8.5 scorecards keep bounded criteria and advisory recommendations", () => {
  const input = {
    jobListingId: "job-1",
    userId: "candidate-1",
    technical: 4,
    communication: 3,
    problemSolving: 5,
    evidence: "Explained a concrete incident response and the checks used.",
    recommendation: "discuss" as const,
  }
  assert.ok(panelCardSchema.safeParse(input).success)
  assert.ok(panelCardFormSchema.safeParse({ ...input, technical: "4", communication: "3", problemSolving: "5" }).success)
  assert.equal(panelCardSchema.safeParse({ ...input, technical: 6 }).success, false)
  assert.equal(panelCardSchema.safeParse({ ...input, recommendation: "hire" }).success, false)
  assert.equal(panelCardSchema.safeParse({ ...input, evidence: "" }).success, false)
})

test("comparison page is vacancy-scoped and presents evidence without auto-decisions", () => {
  const source = readFileSync(resolve(process.cwd(), "src/app/employer/comparison/page.tsx"), "utf8")
  assert.match(source, /searchParams: Promise/)
  assert.match(source, /loadComparison\(a, jobId\)/)
  assert.match(source, /Collaborative evidence/)
  assert.match(source, /never changes an application stage|never changes.*hiring decision/i)
  assert.doesNotMatch(source, /changeCandidate|hired|denied/)
})

test("panel data names the verified vacancy, introduction and self-exclusion gates", () => {
  const source = readFileSync(resolve(process.cwd(), "src/features/recruitment/panel/data.ts"), "utf8")
  assert.match(source, /isNotNull\(organizations\.verifiedAt\)/)
  assert.match(source, /isNotNull\(jobs\.approvedAt\)/)
  assert.match(source, /isNotNull\(applications\.introducedAt\)/)
  assert.match(source, /ne\(applications\.userId, a\.userId\)/)
  assert.match(source, /export async function saveCard\(/)
  assert.match(source, /onConflictDoUpdate/)
})
