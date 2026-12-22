import { db } from "@/drizzle/db"
import { UserResumeTable as resumes, ResumeFileTable as files } from "@/drizzle/schema"
import { and, eq, isNull } from "drizzle-orm"
import { extractPdfText, summarizeText } from "./extract"
import { embed } from "./embeddings"

export async function currentSummary(userId: string) {
  const [row] = await db.select({
    key: resumes.resumeFileKey, summary: resumes.aiSummary, state: resumes.summaryState,
  }).from(resumes).innerJoin(files, and(eq(files.key, resumes.resumeFileKey), eq(files.userId, resumes.userId)))
    .where(eq(resumes.userId, userId))
  return row
}

export async function summarizeVersion(userId: string, key: string) {
  const version = and(eq(resumes.userId, userId), eq(resumes.resumeFileKey, key), isNull(resumes.aiSummary))
  const [row] = await db.select({ content: files.content }).from(resumes)
    .innerJoin(files, and(eq(files.key, resumes.resumeFileKey), eq(files.userId, resumes.userId)))
    .where(version)
  if (!row) return "skipped"

  let summary: string | null = null
  let state: "ready" | "failed" | "unreadable" = "failed"
  try {
    const text = await extractPdfText(row.content)
    if (text) summary = await summarizeText(text, embed)
    state = summary ? "ready" : "unreadable"
  } catch {
    // Extraction errors can contain CV content. Keep those out of logs and events.
  }
  // A replacement or another worker may have completed while the model was running.
  const [saved] = await db.update(resumes).set({
    aiSummary: summary, summaryState: state, updatedAt: resumes.updatedAt,
  }).where(version).returning({ key: resumes.resumeFileKey })
  return saved ? state : "skipped"
}
