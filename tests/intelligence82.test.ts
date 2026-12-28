import test from "node:test"
import assert from "node:assert/strict"
import {
  latestAssessmentPerApplication,
  publicAssessmentSignal,
  summarizeTalentIntelligence,
  type AssessmentSignal,
} from "../src/features/admin/intelligence"

const at = (seconds: number) => new Date(seconds * 1000)

function assessment(overrides: Partial<AssessmentSignal> = {}): AssessmentSignal {
  return {
    jobListingId: "job-kampala",
    userId: "candidate-a",
    version: 1,
    status: "reviewed",
    decision: "advance",
    submittedAt: at(10),
    updatedAt: at(20),
    ...overrides,
  }
}

test("Phase 8.2 keeps only the latest submitted assessment per application", () => {
  const latest = latestAssessmentPerApplication([
    assessment({ version: 1, decision: "decline", updatedAt: at(20) }),
    assessment({ version: 2, decision: "advance", updatedAt: at(30) }),
    assessment({ userId: "candidate-b", version: 1, status: "draft", submittedAt: at(40) }),
    assessment({ userId: "candidate-c", version: 1, status: "submitted", decision: null }),
  ])

  assert.deepEqual(latest.map(row => [row.userId, row.version, row.decision]), [
    ["candidate-a", 2, "advance"],
    ["candidate-c", 1, null],
  ])
})

test("Phase 8.2 aggregates public Uganda demand without applicant or draft fields", () => {
  const latest = latestAssessmentPerApplication([
    assessment({ version: 1, decision: "decline", updatedAt: at(20) }),
    assessment({ version: 2, decision: "advance", updatedAt: at(30) }),
    assessment({ jobListingId: "job-kampala", userId: "candidate-b", version: 1, decision: null, status: "submitted" }),
    assessment({ jobListingId: "job-gulu", userId: "candidate-c", version: 1, decision: "decline" }),
    assessment({ jobListingId: "job-gulu", userId: "candidate-d", version: 1, status: "draft", submittedAt: null }),
  ])
  const publicAssessments = latest.map(publicAssessmentSignal)
  const result = summarizeTalentIntelligence(
    [
      { id: "job-kampala", title: "Analyst", description: "Use Excel and SQL for district reporting.", district: "Kampala" },
      { id: "job-gulu", title: "Field officer", description: "Coordinate community mobilisation and fieldwork.", district: "Gulu" },
    ],
    [
      { jobListingId: "job-kampala", stage: "applied" },
      { jobListingId: "job-kampala", stage: "interested" },
      { jobListingId: "job-gulu", stage: "denied" },
    ],
    publicAssessments,
  )

  assert.equal(result.stats.assessments, 3)
  assert.equal(result.stats.advanceRate, 50)
  assert.equal(result.outcomes.advance, 1)
  assert.equal(result.outcomes.decline, 1)
  assert.equal(result.outcomes.pending, 1)
  assert.equal(result.districts.find(row => row.district === "Kampala")?.advanceRate, 100)
  assert.equal(result.districts.find(row => row.district === "Gulu")?.advanceRate, 0)
  assert.deepEqual(result.skills.slice(0, 4).map(row => row.skill), ["Community mobilisation", "Excel", "Fieldwork", "SQL"])
  assert.equal(result.applicationStages.applied, 1)
  assert.equal(result.applicationStages.interested, 1)
  assert.equal(result.applicationStages.denied, 1)
  assert.doesNotMatch(JSON.stringify(result), /candidate-|score|submittedAt|reviewedAt|draft/)
})
