import { randomUUID } from "node:crypto"
import { and, eq, notExists } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  JobListingApplicationTable as applications, ResumeFileTable as files,
  UserResumeTable as resumes, UserTable,
} from "@/drizzle/schema"

export async function saveResume(userId: string, content: Buffer) {
  const key = randomUUID()
  return db.transaction(async tx => {
    // Serialize even two first uploads, when there is no current résumé row to lock.
    await tx.select({ id: UserTable.id }).from(UserTable).where(eq(UserTable.id, userId)).for("no key update")
    const [previous] = await tx.select({ key: resumes.resumeFileKey }).from(resumes)
      .where(eq(resumes.userId, userId)).for("update")
    await tx.insert(files).values({ userId, key, content })
    const metadata = { resumeFileKey: key, resumeFileUrl: "/api/resume", aiSummary: null, summaryState: "pending" as const }
    await tx.insert(resumes).values({ userId, ...metadata })
      .onConflictDoUpdate({ target: resumes.userId, set: { ...metadata, updatedAt: new Date() } })
    if (previous) {
      await tx.delete(files).where(and(
        eq(files.key, previous.key), eq(files.userId, userId),
        notExists(tx.select({ id: applications.jobListingId }).from(applications)
          .where(eq(applications.resumeFileKey, previous.key))),
      ))
    }
    return key
  })
}

export async function getResume(userId: string) {
  const [file] = await db.select({ content: files.content }).from(files)
    .innerJoin(resumes, eq(files.key, resumes.resumeFileKey))
    .where(and(eq(files.userId, userId), eq(resumes.userId, userId)))
  return file?.content
}
