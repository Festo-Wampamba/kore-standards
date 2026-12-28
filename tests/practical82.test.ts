import test from "node:test"
import assert from "node:assert/strict"
import { workSample } from "../src/features/vetting/practical"
import { assessmentProgress } from "../src/features/vetting/progress"
import { buildInterview } from "../src/features/vetting/questions"

test("new interviews preserve a single concrete Uganda work sample in the question snapshot", async () => {
  const job = { title:"Junior accountant", district:"Wakiso", city:"Entebbe",
    description:"Reconcile daily mobile money payments.", locationRequirement:"hybrid", experienceLevel:"junior" }
  const { questions } = await buildInterview(job)
  assert.equal(questions.filter(q => q.sample).length, 1)
  assert.match(questions[0].prompt, /Entebbe/)
  const sample = questions[0].sample
  assert.ok(sample)
  assert.match(sample.facts[0], /UGX 45,000/)
  assert.deepEqual(JSON.parse(JSON.stringify(sample)), workSample(job.title, ""))
  assert.equal(questions.length, 3)
})

test("practical briefs give role-specific outputs and human assessment criteria", () => {
  const samples = ["Bookkeeper", "Software developer", "Research analyst", "Teacher", "Customer service",
    "Warehouse attendant", "Field officer"].map(title => workSample(title, "Prepare visit notes"))
  assert.equal(new Set(samples.map(s => s.skill)).size, samples.length)
  for (const sample of samples) {
    assert.equal(sample.checks.length, 3)
    assert.equal(sample.facts.length, 3)
    assert.ok(sample.deliverable.length > 50)
  }
  assert.match(samples[6].facts[0], /Prepare visit notes/)
})

test("candidate dashboard separates retry, human review, past appointments and introductions", () => {
  const now = new Date("2026-12-28T08:00Z")
  const open = { approved:now, verified:now, stage:"applied", introduced:null, interview:null, decision:null, interviewTime:null }
  assert.deepEqual(assessmentProgress([open, {...open, interview:"draft"}, {...open, verified:null},
    {...open, interview:"reviewed", decision:"retry"}, {...open, stage:"denied"}, {...open, interview:"human"},
    {...open, interview:"scheduled", interviewTime:new Date(0)}, {...open, interview:"scheduled", interviewTime:now},
    {...open, introduced:now}], now), {action:3, waiting:2, scheduled:1, introduced:1})
})
