import { and, count, eq, lt, notExists } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { ResumeFileTable as files, UserResumeTable as current, JobListingApplicationTable as submitted } from "@/drizzle/schema"

// Measure age from upload. A referenced file is always exempt, regardless of age.
export async function unusedResumes(days: number, apply = false) {
  if (!Number.isInteger(days) || days < 1 || days > 36500) throw new Error("Invalid retention period")
  const eligible = and(
    lt(files.createdAt, new Date(Date.now() - days * 86400000)),
    notExists(db.select({ id: current.userId }).from(current).where(eq(current.resumeFileKey, files.key))),
    notExists(db.select({ id: submitted.userId }).from(submitted).where(eq(submitted.resumeFileKey, files.key))),
  )
  if (apply) return (await db.delete(files).where(eligible)).rowCount
  const [row] = await db.select({ total: count() }).from(files).where(eligible)
  return row.total
}
