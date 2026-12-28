import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { resolve } from "node:path"
import {
  filterReviewDeskCases,
  filterReviewDeskVacancies,
  parseReviewDeskFilters,
  reviewDeskCaseStage,
  summarizeReviewDesk,
  type ReviewDeskCase,
  type ReviewDeskVacancy,
} from "../src/features/recruitment/desk"

const now = new Date("2027-01-18T06:00:00.000Z")
const cases: ReviewDeskCase[] = [
  {
    id: "vacancy-a:candidate-1",
    jobId: "vacancy-a",
    vacancy: "Field Operations Lead",
    employer: "Kampala Health Cooperative",
    candidateId: "candidate-1",
    candidateName: "Amina Nakato",
    stage: "submitted",
    scheduledAt: null,
    submittedAt: new Date("2027-01-17T10:00:00.000Z"),
  },
  {
    id: "vacancy-a:candidate-2",
    jobId: "vacancy-a",
    vacancy: "Field Operations Lead",
    employer: "Kampala Health Cooperative",
    candidateId: "candidate-2",
    candidateName: "Daniel Okello",
    stage: "due",
    scheduledAt: new Date("2027-01-18T05:30:00.000Z"),
    submittedAt: new Date("2027-01-15T10:00:00.000Z"),
  },
  {
    id: "vacancy-b:candidate-3",
    jobId: "vacancy-b",
    vacancy: "Finance Associate",
    employer: "Gulu Savings Group",
    candidateId: "candidate-3",
    candidateName: "Grace Atim",
    stage: "scheduled",
    scheduledAt: new Date("2027-01-19T09:30:00.000Z"),
    submittedAt: new Date("2027-01-16T10:00:00.000Z"),
  },
]

const vacancy = (id: string, title: string, employer: string): ReviewDeskVacancy => ({
  id,
  title,
  employer,
  organizationId: `org-${id}`,
  status: "published",
  description: "Synthetic vacancy",
  wage: null,
  wageInterval: null,
  district: null,
  city: null,
  type: "full-time",
  experienceLevel: "mid-level",
  locationRequirement: "hybrid",
  isFeatured: false,
  reviewToken: null,
  reviewRequest: null,
  reviewerId: "reviewer-1",
  verificationRequest: false,
})

const vacancies = [
  vacancy("vacancy-a", "Field Operations Lead", "Kampala Health Cooperative"),
  vacancy("vacancy-b", "Finance Associate", "Gulu Savings Group"),
]

test("review desk parses safe URL state and makes due explicit", () => {
  assert.deepEqual(parseReviewDeskFilters({ q: " Amina ", stage: "scheduled", vacancy: "vacancy-a" }), {
    query: "Amina",
    stage: "scheduled",
    vacancy: "vacancy-a",
  })
  assert.equal(parseReviewDeskFilters({ stage: "not-a-stage" }).stage, "all")
  assert.equal(parseReviewDeskFilters({ stage: "scheduled", due: "1" }).stage, "due")
})

test("review desk classifies Kampala appointments by the instant, not server locale", () => {
  assert.equal(reviewDeskCaseStage({ status: "scheduled", scheduledAt: new Date("2027-01-18T05:30:00.000Z") }, now), "due")
  assert.equal(reviewDeskCaseStage({ status: "scheduled", scheduledAt: new Date("2027-01-19T09:30:00.000Z") }, now), "scheduled")
  assert.equal(reviewDeskCaseStage({ status: "submitted" }, now), "submitted")
  assert.equal(reviewDeskCaseStage({ status: "draft" }, now), "new")
  assert.equal(reviewDeskCaseStage({}, now), "new")
})

test("search, stage and vacancy filters stay inside the assigned case set", () => {
  assert.deepEqual(filterReviewDeskCases(cases, { query: "amina", stage: "all", vacancy: "" }).map(item => item.candidateId), ["candidate-1"])
  assert.deepEqual(filterReviewDeskCases(cases, { query: "", stage: "due", vacancy: "" }).map(item => item.candidateId), ["candidate-2"])
  assert.deepEqual(filterReviewDeskCases(cases, { query: "", stage: "all", vacancy: "vacancy-b" }).map(item => item.candidateId), ["candidate-3"])
  assert.deepEqual(filterReviewDeskVacancies(vacancies, cases, { query: "Grace", stage: "all", vacancy: "" }).map(item => item.id), ["vacancy-b"])
  assert.deepEqual(filterReviewDeskVacancies(vacancies, cases, { query: "", stage: "due", vacancy: "" }).map(item => item.id), ["vacancy-a"])
})

test("workload summary is derived from already-scoped assigned rows", () => {
  assert.deepEqual(summarizeReviewDesk(cases, vacancies), {
    cases: 3,
    scheduled: 1,
    due: 1,
    vacancies: 2,
  })
})

test("desk data gates independence before candidate data and excludes drafts", () => {
  const source = readFileSync(resolve(process.cwd(), "src/features/recruitment/desk-data.ts"), "utf8")
  const independenceGate = source.indexOf("const independentQueue")
  const candidateQuery = source.indexOf("const candidateRows")
  assert.ok(independenceGate >= 0 && independenceGate < candidateQuery)
  assert.match(source, /eq\(jobs\.reviewerId, a\.userId\)/)
  assert.match(source, /ne\(jobs\.status, "draft"\)/)
  assert.match(source, /ne\(attempts\.status, "draft"\)/)
})

test("review page keeps verifier controls and the existing Applicants component", () => {
  const source = readFileSync(resolve(process.cwd(), "src/app/review/page.tsx"), "utf8")
  assert.match(source, /<Applicants\s+a=\{a\}/)
  assert.match(source, /name="token" value=\{job\.reviewToken\}/)
  assert.match(source, /value="approve"/)
  assert.match(source, /value="return"/)
  assert.doesNotMatch(source, /reviewQueue\(/)
})
