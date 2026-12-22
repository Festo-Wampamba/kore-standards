import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm"

type CountRow = { count: number }

async function main() {
  let close: (() => Promise<unknown>) | undefined

  try {
    const [{ db }, schema, { publicVacancy }] = await Promise.all([
      import("../src/drizzle/db"),
      import("../src/drizzle/schema"),
      import("../src/features/recruitment/visibility"),
    ])
    close = () => db.$client.end()

    const {
      JobListingApplicationTable: applications,
      JobListingTable: jobs,
      OrganizationTable: organizations,
      ResumeFileTable: resumeFiles,
    } = schema
    const count = sql<number>`count(*)`.mapWith(Number)

    const [
      [published],
      [approvedPublic],
      [missingVacancyApproval],
      [missingEmployerVerification],
      [inconsistentStages],
      [introducedApplicationsMissingResume],
    ] = await Promise.all([
      db.select({ count }).from(jobs).where(eq(jobs.status, "published")),
      db.select({ count }).from(jobs).where(publicVacancy()),
      db.select({ count }).from(jobs).where(and(
        eq(jobs.status, "published"),
        isNull(jobs.approvedAt),
      )),
      db.select({ count }).from(jobs).leftJoin(
        organizations, eq(organizations.id, jobs.organizationId),
      ).where(and(
        eq(jobs.status, "published"),
        isNull(organizations.verifiedAt),
      )),
      db.select({ count }).from(applications).where(or(
        and(isNotNull(applications.introducedAt), eq(applications.stage, "applied")),
        and(isNull(applications.introducedAt), or(
          eq(applications.stage, "interested"),
          eq(applications.stage, "interviewed"),
          eq(applications.stage, "hired"),
        )),
      )),
      db.select({ count }).from(applications).leftJoin(
        resumeFiles,
        and(
          eq(resumeFiles.key, applications.resumeFileKey),
          eq(resumeFiles.userId, applications.userId),
        ),
      ).where(and(
        isNotNull(applications.introducedAt),
        isNull(resumeFiles.key),
      )),
    ]) as [CountRow[], CountRow[], CountRow[], CountRow[], CountRow[], CountRow[]]

    const report = {
      published: published?.count ?? 0,
      approvedPublic: approvedPublic?.count ?? 0,
      missingVacancyApproval: missingVacancyApproval?.count ?? 0,
      missingEmployerVerification: missingEmployerVerification?.count ?? 0,
      inconsistentStages: inconsistentStages?.count ?? 0,
      introducedApplicationsMissingResume: introducedApplicationsMissingResume?.count ?? 0,
    }
    const blockers = Object.entries(report)
      .filter(([name, value]) => name !== "published" && name !== "approvedPublic" && value > 0)
      .map(([check, count]) => ({ check, count }))

    console.log(JSON.stringify({ ...report, blockers, ok: blockers.length === 0 }))
    if (blockers.length > 0) process.exitCode = 1
  } catch {
    console.error("Vacancy audit failed. Check database access and migration state.")
    process.exitCode = 1
  } finally {
    await close?.().catch(() => undefined)
  }
}

void main()
