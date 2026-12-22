import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { existsSync } from "node:fs"
import { eq, inArray } from "drizzle-orm"
import { embed, cosine } from "../src/features/matching/embeddings"
import { rankJobs, type MatchJob } from "../src/features/matching/rank"

const hasModel = existsSync(".models/minilm/model_quantized.onnx")

// A real, one-page synthetic PDF. No applicant fixtures or network access.
function sampleCV() {
  const lines = ["Skills", "PostgreSQL, TypeScript, Node.js", "Work experience",
    "Built database services for a transport company", "Education", "BSc Software Engineering"]
  const stream = "BT /F1 12 Tf 60 740 Td " + lines.map(s => "(" + s + ") Tj 0 -24 Td").join(" ") + " ET\n"
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "endstream", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
  let pdf = "%PDF-1.4\n"
  const offsets = objects.map((obj, i) => {
    const offset = pdf.length
    pdf += (i + 1) + " 0 obj\n" + obj + "\nendobj\n"
    return String(offset).padStart(10, "0") + " 00000 n \n"
  })
  const start = pdf.length
  return Buffer.from(pdf + "xref\n0 6\n0000000000 65535 f \n" + offsets.join("") +
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" + start + "\n%%EOF\n")
}

test("local semantic search retrieves a related role missed by exact keywords", { skip: !hasModel }, async () => {
  const common = { city: null, district: null, type: "full-time", experienceLevel: "junior",
    locationRequirement: "remote", wage: null, wageInterval: null } as const
  const vacancies: MatchJob[] = [
    { ...common, id: "health", title: "Registered nurse", description: "Hospital ward patient assessment and treatment" },
    { ...common, id: "tax", title: "Accountant", description: "Balance ledgers and file tax returns" },
  ]
  const query = "clinical healthcare"
  const vectors = await embed([query, ...vacancies.map(j => j.title + ". " + j.description)])
  assert.ok(vectors)
  const scores = new Map(vacancies.map((j, i) => [j.id, cosine(vectors[0], vectors[i+1])]))
  assert.equal(rankJobs(query, vacancies).length, 0)
  assert.equal(rankJobs(query, vacancies, scores)[0]?.id, "health")
  assert.ok(scores.get("health")! > scores.get("tax")!)
})

test("versioned summaries and recommendations isolate users, verified roles and previous applications", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { UserTable, OrganizationTable, JobListingTable, JobListingApplicationTable } = await import("../src/drizzle/schema")
  const { saveResume } = await import("../src/features/users/db/resumes")
  const { summarizeVersion, currentSummary } = await import("../src/features/matching/summary")
  const { findMatches, searchInput } = await import("../src/features/matching/search")
  const [owner, stranger, org, job] = Array.from({length:4}, () => randomUUID())
  t.after(async () => {
    await db.delete(OrganizationTable).where(eq(OrganizationTable.id, org))
    await db.delete(UserTable).where(inArray(UserTable.id, [owner, stranger]))
    await db.$client.end()
  })
  await db.insert(UserTable).values([owner,stranger].map(id => ({ id, email: id+"@example.invalid", name:"QA", imageUrl:"" })))
  await db.insert(OrganizationTable).values({ id:org, name:"QA", verifiedAt:new Date() })
  const vacancy = { title:"PostgreSQL engineer", description:"Build database services using Node.js and TypeScript",
    type:"full-time", locationRequirement:"hybrid", city:"Entebbe", district:"Wakiso",
    experienceLevel:"junior", organizationId:org, approvedAt:new Date(), status:"published", postedAt:new Date() } as const
  await db.insert(JobListingTable).values([{ ...vacancy, id:job }, { ...vacancy, approvedAt:null }, { ...vacancy,status:"draft" }])
  const oldKey = await saveResume(owner, Buffer.from("invalid"))
  assert.equal(await summarizeVersion(owner, oldKey), "unreadable")
  const key = await saveResume(owner, sampleCV())
  assert.equal(await summarizeVersion(owner, oldKey), "skipped")
  assert.equal(await summarizeVersion(stranger, key), "skipped")
  assert.equal((await currentSummary(owner))?.state, "pending")
  assert.equal(await summarizeVersion(owner, key), "ready")
  assert.match((await currentSummary(owner)).summary!, /PostgreSQL/)
  assert.equal(await summarizeVersion(owner, key), "skipped")
  assert.equal(await findMatches(stranger, { mode:"resume" }), null)
  assert.ok(!searchInput.safeParse({ mode:"resume", userId: owner }).success)
  const recommendations = await findMatches(owner, { mode:"resume" })
  const ours = recommendations?.matches.filter(m => m.job.employer === "QA")
  assert.deepEqual(ours?.map(m => m.job.id), [job])
  assert.ok(!JSON.stringify(ours).includes("transport company"))
  await db.insert(JobListingApplicationTable).values({jobListingId:job, userId:owner, resumeFileKey:key})
  assert.ok(!(await findMatches(owner, {mode:"resume"}))?.matches.some(m => m.job.id === job))
  const search = await findMatches(owner, { mode:"search", query:"PostgreSQL in Wakiso" })
  assert.ok(search?.matches.some(m => m.job.id === job))
  await saveResume(owner, Buffer.from("new version"))
  assert.equal(await summarizeVersion(owner, key), "skipped")
  assert.equal((await currentSummary(owner)).summary, null)
})
