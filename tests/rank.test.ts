import assert from "node:assert/strict"
import test from "node:test"
import { rankJobs, type MatchJob } from "../src/features/matching/rank"

const job = (overrides: Partial<MatchJob> = {}): MatchJob => ({
  id: "job",
  title: "Frontend developer",
  description: "Build accessible React applications for a growing team.",
  city: "Kampala",
  district: "Kampala",
  wage: 2_000_000,
  wageInterval: "monthly",
  type: "full-time",
  experienceLevel: "mid-level",
  locationRequirement: "hybrid",
  ...overrides,
})

test("ranks a keyword match above unrelated jobs and omits unrelated jobs", () => {
  const results = rankJobs("frontend developer", [
    job({ id: "frontend" }),
    job({
      id: "accounting",
      title: "Accounts assistant",
      description: "Reconcile invoices and prepare monthly reports.",
      city: "Gulu",
      district: "Gulu",
    }),
  ])

  assert.deepEqual(results.map(result => result.id), ["frontend"])
  assert.ok(results[0].reasons.some(reason => reason.includes("Title matches")))
})

test("applies Uganda location, remote, level, type, and UGX salary constraints", () => {
  const results = rankJobs(
    "senior remote full-time developer in Kampala earning at least UGX 2m monthly",
    [
      job({ id: "match", title: "Senior frontend developer", locationRequirement: "remote", experienceLevel: "senior" }),
      job({ id: "onsite", title: "Senior frontend developer", locationRequirement: "in-office", experienceLevel: "senior" }),
      job({ id: "junior", title: "Junior frontend developer", locationRequirement: "remote", experienceLevel: "junior", wage: 1_000_000 }),
      job({ id: "gulu", title: "Senior frontend developer", locationRequirement: "remote", experienceLevel: "senior", city: "Gulu", district: "Gulu" }),
    ],
  )

  assert.deepEqual(results.map(result => result.id), ["match"])
  assert.ok(results[0].reasons.some(reason => reason.includes("Kampala")))
  assert.ok(results[0].reasons.some(reason => reason.includes("salary")))
})

test("uses semantic similarities as a hybrid signal", () => {
  const baseline = rankJobs("software engineer", [
    job({ id: "exact", title: "Software engineer", description: "TypeScript backend services." }),
    job({ id: "semantic", title: "Platform developer", description: "Build APIs and production systems." }),
  ])
  const hybrid = rankJobs(
    "software engineer",
    [
      job({ id: "exact", title: "Software engineer", description: "TypeScript backend services." }),
      job({ id: "semantic", title: "Platform developer", description: "Build APIs and production systems." }),
    ],
    new Map([["semantic", 0.95], ["exact", 0.45]]),
  )

  assert.equal(baseline[0].id, "exact")
  assert.ok(!baseline.some(result => result.id === "semantic"))
  assert.ok(hybrid.some(result => result.id === "semantic"))
  assert.ok(hybrid.find(result => result.id === "semantic")?.reasons.includes("Related skills or job description"))
})

test("profile mode does not hard-filter qualifications or location", () => {
  const candidate = job({
    id: "candidate-fit",
    title: "Frontend developer",
    city: "Gulu",
    district: "Gulu",
    experienceLevel: "junior",
    locationRequirement: "in-office",
  })
  const query = "senior frontend developer in Kampala remote"

  assert.deepEqual(rankJobs(query, [candidate]), [])
  assert.deepEqual(rankJobs(query, [candidate], undefined, true).map(result => result.id), ["candidate-fit"])
})

test("keeps remote listings without a city and does not let location replace subject relevance", () => {
  const remote = job({ id: "remote", title: "Remote nurse", city: null, district: null, locationRequirement: "remote" })
  const kampalaAccountant = job({ id: "accountant", title: "Accountant", city: "Kampala", district: "Kampala" })

  assert.deepEqual(rankJobs("remote nurse", [remote]).map(result => result.id), ["remote"])
  assert.deepEqual(rankJobs("nurse in Kampala", [kampalaAccountant]), [])
})

test("parses raw UGX amounts and respects daily/yearly intervals", () => {
  const results = rankJobs("salary at least UGX 500k daily", [
    job({ id: "daily", wage: 500_000, wageInterval: "daily" }),
    job({ id: "yearly", wage: 156_000_000, wageInterval: "yearly" }),
    job({ id: "low", wage: 100_000, wageInterval: "daily" }),
  ])

  assert.deepEqual(results.map(result => result.id), ["daily"])
  assert.ok(!results.some(result => result.id === "low"))

  const yearly = rankJobs("salary at least UGX 156m yearly", [
    job({ id: "daily", wage: 500_000, wageInterval: "daily" }),
    job({ id: "yearly", wage: 156_000_000, wageInterval: "yearly" }),
  ])
  assert.deepEqual(yearly.map(result => result.id), ["yearly"])

  const commaAmount = rankJobs("developer salary 2,000,000 monthly", [
    job({ id: "comma", title: "Frontend developer", wage: 2_000_000, wageInterval: "monthly" }),
    job({ id: "lower", title: "Frontend developer", wage: 1_000_000, wageInterval: "monthly" }),
  ])
  assert.deepEqual(commaAmount.map(result => result.id), ["comma"])

  const decimalAfterExperience = rankJobs("developer with 3 years experience salary 2.5m monthly", [
    job({ id: "decimal", title: "Frontend developer", wage: 2_500_000, wageInterval: "monthly" }),
    job({ id: "wrong", title: "Frontend developer", wage: 3, wageInterval: "monthly" }),
  ])
  assert.deepEqual(decimalAfterExperience.map(result => result.id), ["decimal"])
})

test("salary-only requests honor UGX minimums, ceilings and explicit pay periods", () => {
  const roles = [job({ id: "a", wage: 2_800_000 }), job({ id: "b", wage: 1_800_000 }),
    job({ id: "c", wage: 2_800_000, wageInterval: "yearly" })]
  assert.deepEqual(rankJobs("at least UGX 2,000,000 per month", roles).map(r => r.id), ["a"])
  assert.deepEqual(rankJobs("jobs paying not more than UGX 2m monthly", roles).map(r => r.id), ["b"])
  assert.deepEqual(rankJobs("UGX 2,000,000", [job()]).map(r => r.id), ["job"])
})
