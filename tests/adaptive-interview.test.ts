import assert from "node:assert/strict"
import test from "node:test"
import { candidateGuidance } from "../src/features/vetting/guidance"
import { buildInterview, followUp, type Question } from "../src/features/vetting/questions"

const question: Question = {
  criterion: "Practical Community health nurse judgement",
  prompt: "For the Community health nurse role, how would you handle a safe patient handover?",
  rubric: "Human scoring evidence for a safe patient handover.",
}

test("followUp uses the candidate's method and measured result", async () => {
  const result = await followUp(
    question,
    "I used a triage checklist and reduced the average handover delay by 20 percent.",
  )

  assert.match(result, /triage checklist/i)
  assert.match(result, /20 percent/i)
  assert.match(result, /baseline|starting point/i)
  assert.doesNotMatch(result, /score|rating|points|pass|fail/i)
})

test("followUp asks for fair, safe adaptation when the answer names a local constraint", async () => {
  const result = await followUp(
    question,
    "During a network outage, I used the paper register and called the health team when service returned.",
  )

  assert.match(result, /network/i)
  assert.match(result, /safe and fair/i)
  assert.match(result, /evidence/i)
  assert.doesNotMatch(result, /score|rating|points|pass|fail/i)
})

test("followUp does not echo contact or identity details", async () => {
  const result = await followUp(
    question,
    "I used a handover checklist. Contact me at candidate@example.com or +256 700 123 456; my NIN is 123456789.",
  )

  assert.match(result, /handover checklist/i)
  assert.doesNotMatch(result, /candidate@example\.com|\+256|123456789|nin/i)
})

test("candidate guidance welcomes varied Ugandan evidence contexts", () => {
  const guidance = candidateGuidance(question).join(" ")

  assert.match(guidance, /formal job title.*not required/i)
  assert.match(guidance, /informal work/i)
  assert.match(guidance, /volunteering/i)
  assert.match(guidance, /community work/i)
  assert.match(guidance, /family enterprise/i)
  assert.match(guidance, /sensitive details/i)
})

test("role-specific questions retain human evidence boundaries", async () => {
  const result = await buildInterview({
    title: "Community health nurse",
    description: "Assess patients, provide safe treatment, and keep accurate clinical records in Gulu.",
    experienceLevel: "mid-level",
    locationRequirement: "in-office",
    city: "Gulu",
    district: "Gulu",
  })

  assert.equal(result.questions.length, 3)
  assert.ok(result.questions.some(item => /formal job title|employer name/i.test(item.prompt)))
  assert.ok(result.questions.every(item => /Human scoring evidence/i.test(item.rubric)))
  assert.ok(result.questions.every(item => /do not infer ability/i.test(item.rubric)))
  assert.ok(result.questions.some(item => /Gulu/i.test(item.prompt)))
})
