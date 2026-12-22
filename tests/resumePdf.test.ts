import assert from "node:assert/strict"
import test from "node:test"
import { maxResumeBytes } from "../src/features/users/resumeLimits"
import { readResumePdf } from "../src/features/users/resumePdf"

const read = (body: string, type = "application/pdf") =>
  readResumePdf(new Request("http://localhost/api/resume", {
    method: "POST", headers: { "Content-Type": type }, body,
  }))

test("PDF envelope accepts classic and streamed cross-reference sections", async () => {
  for (const xref of ["xref", "7 0 obj"]) {
    const body = `%PDF-1.7\n${xref}\nstartxref\n9\n%%EOF\n`
    assert.equal((await read(body))?.toString(), body)
  }
})

test("résumé validation rejects disguised, truncated and oversized uploads", async () => {
  const body = "%PDF-1.7\nxref\nstartxref\n9\n%%EOF"
  assert.equal(await read(body, "text/plain"), undefined)
  assert.equal(await read(body.replace("PDF", "TXT")), undefined)
  assert.equal(await read(body.slice(0, -3)), undefined)
  assert.equal(await read(body.replace("9", "999")), undefined)
  assert.equal(await read(body + " ".repeat(maxResumeBytes)), undefined)
})
