import assert from "node:assert/strict"
import test from "node:test"
import { buildInterview, followUp } from "../src/features/vetting/questions"

const vacancy = {
  title: "Community health nurse",
  description: "Assess patients, provide safe treatment, and keep accurate clinical records. Coordinate referrals with local health teams.",
  experienceLevel: "mid-level",
  locationRequirement: "in-office",
  city: "Gulu",
  district: "Gulu",
}

test("buildInterview creates three distinct, vacancy-specific human-scored questions", async () => {
  const result = await buildInterview(vacancy)

  assert.equal(result.questions.length, 3)
  assert.ok(result.model.length > 0)
  assert.equal(new Set(result.questions.map(question => question.prompt)).size, 3)
  assert.ok(result.questions.every(question => question.criterion.length > 0))
  assert.ok(result.questions.every(question => /0 =|1 =|2 =|3 =|4 =/.test(question.rubric)))
  assert.ok(result.questions.some(question => /clinical records|patients|treatment/i.test(question.prompt)))
  assert.ok(result.questions.some(question => /Gulu/i.test(question.prompt)))
})

test("buildInterview has deterministic local fallback for a sparse vacancy", async () => {
  const result = await buildInterview({
    title: "General assistant",
    description: "",
    experienceLevel: "junior",
    locationRequirement: "remote",
    city: null,
    district: null,
  })

  assert.equal(result.questions.length, 3)
  assert.equal(new Set(result.questions.map(question => question.criterion)).size, 3)
  assert.ok(result.questions.every(question => question.prompt.includes("General assistant")))
})

test("followUp returns a relevant clarifying question without scoring the applicant", async () => {
  const interview = await buildInterview(vacancy)
  const followUpQuestion = await followUp(
    interview.questions[0],
    "I used a triage checklist and reduced the average handover delay by 20 percent.",
  )

  assert.match(followUpQuestion, /\?$/)
  assert.doesNotMatch(followUpQuestion, /score|rating|points|pass|fail/i)
  assert.ok(followUpQuestion.length > 20)
})

test("long titles and short descriptions still supply all three interview topics", async () => {
  const {questions} = await buildInterview({...vacancy,title:"Field coordinator ".repeat(10),description:"QA"})
  assert.equal(questions.length,3)
  assert.ok(questions.every(q=>!q.prompt.includes("undefined")))
  assert.ok(!questions[2].prompt.includes("Gulu, Gulu"))
})
