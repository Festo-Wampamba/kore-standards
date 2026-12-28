import { and, desc, eq, exists, isNotNull, ne } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  InterviewPlanTable as plans, InterviewTable as interviews, JobListingApplicationTable as applications,
  JobListingTable as jobs, OrganizationTable as organizations, UserTable as users,
} from "@/drizzle/schema"
import type { Actor } from "./access"
import { employerHistory } from "./workflow"
import { recommend } from "./recommend"

// An introduction is permission for that vacancy only, never a global talent listing.
export async function discoverTalent(a: Actor) {
  if (!a.orgId || !(a.stage || a.rate)) return []
  const rows = await db.select({
    pools: plans.pools, slots: plans.slots, recruiterMailId: plans.recruiterMailId,
    jobId: jobs.id, title: jobs.title, description: jobs.description,
    district: jobs.district, city: jobs.city, wage: jobs.wage, wageInterval: jobs.wageInterval,
    userId: users.id, name: users.name, email: users.email, letter: applications.coverLetter,
    introduced: applications.introducedAt, rating: applications.rating, stage: applications.stage,
    hasCV: isNotNull(applications.resumeFileKey).mapWith(Boolean),
    verified: exists(db.select({ id: interviews.id }).from(interviews).where(and(
      eq(interviews.jobListingId, applications.jobListingId), eq(interviews.userId, applications.userId),
      eq(interviews.reviewerId, applications.reviewedBy), eq(interviews.status, "reviewed"),
      eq(interviews.decision, "advance"), isNotNull(interviews.reviewedAt),
      isNotNull(interviews.scheduledAt),
    ))).mapWith(Boolean),
  }).from(applications)
    .leftJoin(plans, and(eq(plans.jobListingId,applications.jobListingId),eq(plans.userId,applications.userId)))
    .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .innerJoin(users, eq(users.id, applications.userId))
    .where(and(eq(jobs.organizationId, a.orgId), isNotNull(organizations.verifiedAt),
      isNotNull(jobs.approvedAt), isNotNull(applications.introducedAt), ne(users.id, a.userId)))
    .orderBy(desc(applications.introducedAt), jobs.id, users.id)

  const groups = new Map<string, typeof rows>()
  for (const row of rows) {
    const group = groups.get(row.jobId) ?? []
    group.push(row)
    groups.set(row.jobId, group)
  }
  const profiles = []
  for (const [jobId, group] of groups) {
    const [matches, history] = await Promise.all([
      recommend({ title: group[0].title, description: group[0].description },
        group.map(row => ({ id: row.userId, letter: row.letter }))),
      employerHistory(a, jobId),
    ])
    const lookup = new Map(group.map(row => [row.userId, row]))
    for (const match of matches) {
      const row = lookup.get(match.id)
      if (!row) continue
      const { description, ...profile } = row
      void description
      const events = history.flatMap(({ event }) => event.userId === row.userId ? [event] : [])
      profiles.push({ ...profile, match, events })
    }
  }
  return profiles
}
