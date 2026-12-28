import assert from "node:assert/strict"
import test from "node:test"
import { existsSync } from "node:fs"
import { recommend } from "../src/features/recruitment/recommend"

test("Phase 8.4 canonical aliases match while negated mentions stay out of evidence", async () => {
  const rows = await recommend(
    { title: "JavaScript developer", description: "Use SQL and React." },
    [
      { id: "alias-kampala", letter: "I built web apps with JS and ReactJS." },
      { id: "negative", letter: "I do not use JavaScript and have no SQL experience." },
      { id: "unrelated", letter: "I supported patient care." },
    ],
  )

  assert.deepEqual(rows.map(row => row.id), ["alias-kampala", "negative", "unrelated"])
  assert.deepEqual(rows[0].matched, ["JavaScript", "React"])
  assert.equal(rows[0].directCount, 2)
  assert.equal(rows[1].relevant, false)
  assert.deepEqual(rows[1].matched, [])
  assert.match(rows[1].reason, /Negated mentions were not treated as evidence: SQL, JavaScript/)
  assert.doesNotMatch(rows[0].reason, /Kampala|alias-kampala/i)
})

test("Phase 8.4 explains direct coverage and asks about missing skills", async () => {
  const [row] = await recommend(
    { title: "Data analyst", description: "Use Excel and SQL." },
    [{ id: "partial", letter: "I used Excel to prepare reports." }],
  )

  assert.equal(row.relevant, true)
  assert.deepEqual(row.matched, ["Excel"])
  assert.match(row.reason, /Direct evidence:.*Excel/)
  assert.match(row.reason, /Missing skill prompts:.*SQL/)
  assert.doesNotMatch(row.reason, /;/)
})

test("Phase 8.4 caps missing prompts and orders explicit coverage first", async () => {
  const rows = await recommend(
    { title: "Analyst", description: "Excel, SQL, Python, Java and Git." },
    [
      { id: "one", letter: "I used Excel." },
      { id: "complete", letter: "I used Excel, SQL and Python." },
      { id: "none", letter: null },
    ],
  )

  assert.deepEqual(rows.map(row => row.id), ["complete", "one", "none"])
  assert.deepEqual(rows.map(row => row.directCount), [3, 1, 0])
  assert.equal((rows[2].reason.match(/Ask for a concrete example/g) ?? []).length, 3)
  assert.doesNotMatch(rows[2].reason, /Java|Git/)
  assert.doesNotMatch(JSON.stringify(rows), /reject|decline|score|decision/i)
})

test("Phase 8.4 keeps semantic evidence review-only and below direct evidence", {
  skip: !existsSync(".models/minilm/model_quantized.onnx"),
}, async () => {
  const rows = await recommend(
    { title: "Nursing", description: "" },
    [
      { id: "direct", letter: "I have worked in nursing." },
      { id: "related", letter: "I provided patient care." },
      { id: "none", letter: "I handled logistics." },
    ],
  )

  assert.deepEqual(rows.map(row => row.id), ["direct", "related", "none"])
  assert.equal(rows[0].directCount, 1)
  assert.equal(rows[1].directCount, 0)
  assert.match(rows[1].reason, /Semantic evidence:.*Patient care.*Nursing/)
  assert.equal(rows[1].relevant, true)
  assert.equal(rows[2].relevant, false)
})
