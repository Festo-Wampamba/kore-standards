import assert from "node:assert/strict"
import test from "node:test"
import { extractPdfText, summarizeText } from "../src/features/matching/extract"
import { maxResumeBytes } from "../src/features/users/resumeLimits"

const cvText = `
Jane Doe
jane.doe@example.com | +256 700 123 456 | linkedin.com/in/janedoe

SKILLS
TypeScript, React, PostgreSQL, accessibility testing

WORK EXPERIENCE
Senior Engineer — built reliable web applications and mentored a five-person team.
QA Engineer — automated regression testing for customer workflows.

EDUCATION
BSc Computer Science, Makerere University
AWS Certified Developer
`

function fakeEmbeddings(texts: string[]): Promise<number[][]> {
  return Promise.resolve(texts.map(text => [
    /skills|typescript|react|postgresql|accessibility|tools|technolog/i.test(text) ? 1 : 0,
    /experience|engineer|built|testing|responsibilit|project/i.test(text) ? 1 : 0,
    /qualification|education|bsc|certif|university|training/i.test(text) ? 1 : 0,
  ]))
}

function syntheticPdf(stream: string): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let body = "%PDF-1.4\n"
  const offsets: number[] = []
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(body))
    body += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const startxref = Buffer.byteLength(body)
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += `${offsets.map(offset => `${String(offset).padStart(10, "0")} 00000 n `).join("\n")}\n`
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${startxref}\n%%EOF\n`
  return Buffer.from(body)
}

test("extractPdfText rejects invalid or over-sized input without writing files", async () => {
  assert.equal(await extractPdfText(Buffer.from("not a PDF")), null)
  assert.equal(await extractPdfText(Buffer.concat([
    Buffer.from("%PDF-1.7\n"),
    Buffer.alloc(maxResumeBytes),
  ])), null)
})

test("extractPdfText streams a synthetic PDF through pdftotext", async () => {
  const extracted = await extractPdfText(syntheticPdf("BT /F1 12 Tf 72 720 Td (Skills: TypeScript) Tj ET"))
  assert.match(extracted ?? "", /Skills: TypeScript/)
})

test("summarizeText uses semantic relevance while excluding contact details", async () => {
  let calls = 0
  const summary = await summarizeText(cvText, async texts => {
    calls += 1
    return fakeEmbeddings(texts)
  })

  assert.equal(calls, 1)
  assert.ok(summary)
  assert.match(summary, /Skills:.*TypeScript/i)
  assert.match(summary, /Experience:.*Engineer/i)
  assert.match(summary, /Qualifications:.*BSc/i)
  assert.doesNotMatch(summary, /jane\.doe@example\.com|\+256|linkedin/i)
  assert.ok(summary.length <= 1_000)
})

test("summarizeText falls back to section-aware extraction and rejects non-CVs", async () => {
  const fallback = await summarizeText(cvText, async () => null)
  assert.ok(fallback)
  assert.match(fallback, /TypeScript/i)
  assert.match(fallback, /Senior Engineer/i)
  assert.match(fallback, /Computer Science/i)
  assert.doesNotMatch(fallback, /jane\.doe@example\.com|\+256|linkedin/i)

  assert.equal(
    await summarizeText("This is an ordinary project note with no résumé sections.", async () => null),
    null,
  )
})

test("image-only PDFs remain unreadable without inventing CV text", async () => {
  const pdf = syntheticPdf("q 200 0 0 200 50 400 cm BI /W 2 /H 2 /CS /G /BPC 8 /F /AHx ID 00FFFF00> EI Q")
  assert.equal(await extractPdfText(pdf),null)
})

test("two-column CV extraction preserves both columns and excludes contact details from summaries", async () => {
  const pdf = syntheticPdf([
    "BT /F1 12 Tf 48 730 Td (Skills) Tj ET",
    "BT /F1 12 Tf 320 730 Td (Education) Tj ET",
    "BT /F1 12 Tf 48 700 Td (PostgreSQL and TypeScript) Tj ET",
    "BT /F1 12 Tf 320 700 Td (Makerere University) Tj ET",
    "BT /F1 12 Tf 48 660 Td (Work experience) Tj ET",
    "BT /F1 12 Tf 48 630 Td (QA Engineer testing data systems in Wakiso) Tj ET",
    "BT /F1 12 Tf 48 600 Td (synthetic@example.test) Tj ET",
  ].join("\n"))
  const extracted = await extractPdfText(pdf)
  assert.ok(extracted)
  assert.match(extracted,/PostgreSQL/)
  assert.match(extracted,/Makerere University/)
  const summary = await summarizeText(extracted,async()=>null)
  assert.ok(summary)
  assert.match(summary,/Skills:.*PostgreSQL/)
  assert.match(summary,/Qualifications:.*Makerere University/)
  assert.doesNotMatch(summary,/@example/)
})
