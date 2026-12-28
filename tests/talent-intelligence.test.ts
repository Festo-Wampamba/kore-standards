import test from "node:test"
import assert from "node:assert/strict"
import { skillMentions, prepareForRole } from "../src/features/vetting/skills"
import { evidenceGuide } from "../src/features/vetting/evidence"
import { prepareInput } from "../src/features/vetting/validation"

test("Ugandan role preparation recognises aliases, excludes contact data and keeps claims distinct", () => {
  const plan = prepareForRole("Kampala SACCO operations: Excel, mobile money and bookkeeping",
    "Excel, EXCEL and accounting. Private notes. mobile@money.test")
  assert.deepEqual(plan.shared, ["Excel", "Accounting"])
  assert.deepEqual(plan.explore, ["Mobile money", "SACCO operations"])
  assert.ok(plan.practice.some(item => item.prompt.includes("UGX")))
  assert.ok(!JSON.stringify(plan).includes("Private notes"))
  assert.deepEqual(skillMentions("ReactJS and JavaScript. java@example.net https://sales.com/Excel"), ["JavaScript", "React"])
  assert.deepEqual(skillMentions("Kampala, age 27, divorced, no keywords"), [])
  assert.deepEqual(skillMentions("M&E and community mobilization"), ["Monitoring and evaluation", "Community mobilisation"])
  assert.equal(prepareForRole("Sales Python logistics Excel teaching", "").practice.length, 3)
})

const row = {
  questions: ["stock control", "payroll", "fieldwork"].map(criterion => ({ criterion, prompt: "Describe " + criterion, rubric: "" })),
  answers: ["I joined the project. I checked stock daily.", "I worked with a colleague.", "I organised fieldwork."],
  responses: ["", "I verified payroll.", ""],
}

test("guide falls back to exact submitted passages and never assigns a score", async () => {
  const guide = await evidenceGuide(row, async () => { throw new Error("offline") })
  assert.equal(guide.method, "Keyword search")
  assert.deepEqual(guide.passages.map(item => item.excerpt), ["I checked stock daily.", "I verified payroll.", "I organised fieldwork."])
  assert.doesNotMatch(JSON.stringify(guide), /score|rating|advance|decline/)
  assert.equal((await evidenceGuide({...row,answers:["","",""], responses:["","",""]}, async()=>null)).passages[0].excerpt, null)
})

test("semantic retrieval keeps each interview answer attached to its own criterion", async () => {
  const guide = await evidenceGuide(row, async texts => texts.map(text => text.includes("stock daily") ? [0,1] : [1,0]))
  assert.equal(guide.method, "Local semantic search")
  assert.equal(guide.passages[0].excerpt, "I joined the project.")
  assert.equal(guide.passages[1].excerpt, "I worked with a colleague.")
  assert.equal(guide.passages[2].excerpt, "I organised fieldwork.")
  assert.ok(guide.passages.every(p => p.probe.length > 0))
  const request = {action:"prepare", candidateId:"test", jobId:crypto.randomUUID(), attemptId:crypto.randomUUID(), revision:1}
  assert.ok(prepareInput.safeParse(request).success)
  assert.equal(prepareInput.safeParse({...request,answers:row.answers}).success,false)
})

test("a percent symbol triggers the same evidence check as a written percentage", async () => {
  const { followUp } = await import("../src/features/vetting/questions")
  const question = row.questions[0]
  const result = await followUp(question, "The variance fell by 12.5% after the change.")
  assert.match(result, /12\.5%/)
  assert.match(result, /baseline|starting point/)
})
