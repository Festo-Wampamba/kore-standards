import { and, eq } from "drizzle-orm"
import { cacheTag } from "next/cache"
import { db } from "@/drizzle/db"
import { ResumeFileTable as files, UserResumeTable as resumes } from "@/drizzle/schema"
import { getUserResumeIdTag } from "./cache/userResumes"

export async function getResumeStatus(userId: string) {
  "use cache"
  cacheTag(getUserResumeIdTag(userId))
  const [row] = await db.select({ updatedAt: resumes.updatedAt }).from(resumes)
    .innerJoin(files, eq(files.key, resumes.resumeFileKey))
    .where(and(eq(resumes.userId, userId), eq(files.userId, userId)))
  return row
}
