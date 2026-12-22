import { publicVacancy } from "@/features/recruitment/visibility"
import { db } from "@/drizzle/db"
import { JobListingApplicationTable, JobListingTable, ResumeFileTable, UserResumeTable } from "@/drizzle/schema"
import { and, eq } from "drizzle-orm"

type Application = Pick<typeof JobListingApplicationTable.$inferInsert, "jobListingId" | "userId" | "coverLetter">

export async function insertJobListingApplication(application: Application) {
  return db.transaction(async tx => {
    // Keep both prerequisites valid through commit, even if a listing is delisted concurrently.
    const [listing] = await tx.select({ id: JobListingTable.id }).from(JobListingTable)
      .where(and(eq(JobListingTable.id, application.jobListingId), publicVacancy()))
      .for("share")
    if (!listing) return "unavailable"
    const [resume] = await tx.select({ key: UserResumeTable.resumeFileKey }).from(UserResumeTable)
      .innerJoin(ResumeFileTable, and(eq(ResumeFileTable.key, UserResumeTable.resumeFileKey), eq(ResumeFileTable.userId, application.userId)))
      .where(eq(UserResumeTable.userId, application.userId)).for("share")
    if (!resume) return "unavailable"

    const [row] = await tx.insert(JobListingApplicationTable).values({ ...application, resumeFileKey: resume.key })
      .onConflictDoNothing().returning({ id: JobListingApplicationTable.jobListingId })
    return row ? "created" : "duplicate"
  })
}
