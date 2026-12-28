import assert from "node:assert/strict"
import test from "node:test"
import { recommend } from "../src/features/recruitment/recommend"

test("Phase 8.3 recommends by canonical cover-letter skills and keeps every profile", async () => {
  const result = await recommend(
    { title: "District data analyst", description: "Use Excel and SQL for reporting." },
    [
      { id: "empty", letter: null },
      { id: "match", letter: "I used SQL and Excel to prepare district reports." },
      { id: "other", letter: "I supported patient care and nursing handovers." },
    ],
  )

  assert.deepEqual(result.map(row => row.id), ["match", "empty", "other"])
  assert.deepEqual(result[0].skills, ["Excel", "SQL"])
  assert.deepEqual(result[0].matched, ["Excel", "SQL"])
  assert.equal(result[0].relevant, true)
  assert.equal(result[1].skills.length, 0)
  assert.deepEqual(result[1].matched, [])
  assert.equal(result[1].relevant, false)
  assert.equal(result[2].relevant, false)
  assert.deepEqual(result[2].skills, ["Nursing", "Patient care"])
  assert.doesNotMatch(JSON.stringify(result), /I supported|handovers|district|reporting/i)
  assert.doesNotMatch(JSON.stringify(result), /score|reject|decline/i)
})

test("Phase 8.3 keeps exact recommendations deterministic without personal proxies", async () => {
  const profiles = [
    { id: "first", letter: "Jane Doe, Kampala, age 27. JavaScript and Git." },
    { id: "second", letter: "Amina, Gulu. JavaScript." },
    { id: "none", letter: "Kampala, age 19, divorced." },
  ]
  const first = await recommend({ title: "JavaScript developer", description: "Build reliable web software." }, profiles)
  const second = await recommend({ title: "JavaScript developer", description: "Build reliable web software." }, profiles)

  assert.deepEqual(first, second)
  assert.deepEqual(first.map(row => row.id), ["first", "second", "none"])
  assert.ok(first.slice(0, 2).every(row => row.relevant))
  assert.equal(first[2].relevant, false)
  assert.match(first[0].reason, /JavaScript/)
  assert.doesNotMatch(JSON.stringify(first), /Jane|Amina|Kampala|Gulu|age|divorced/i)
})

test("Uganda accounting advertisements recognize reconciliation in a shared cover letter", async () => {
  const [profile] = await recommend({title:"Finance assistant", description:"Reconcile mobile money receipts."},
    [{id:"one",letter:"I handled cashbook reconciliation."}])
  assert.deepEqual(profile.matched, ["Reconciliation"])
})
