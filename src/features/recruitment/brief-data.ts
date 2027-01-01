import { and, desc, eq, isNotNull, ne } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { InterviewPlanTable as plans, JobListingApplicationTable as apps, JobListingTable as jobs,
  OrganizationTable as orgs, PanelCardTable as cards, UserTable as reviewers } from "@/drizzle/schema"
import type { Actor } from "./access"
import { extractBrief } from "./brief"

export async function loadBrief(a: Actor, jobId: string, candidateId: string, summarize = extractBrief) {
  if (!a.orgId || !(a.rate || a.stage) || a.userId === candidateId) return null
  const scope = and(eq(jobs.id, jobId), eq(jobs.organizationId, a.orgId), ne(jobs.status, "draft"),
    isNotNull(jobs.approvedAt), isNotNull(orgs.verifiedAt), eq(apps.userId, candidateId),
    isNotNull(apps.introducedAt), isNotNull(plans.summaryConsentAt))
  const read = () => db.select({title: jobs.title, name: reviewers.name, evidence: cards.evidence,
    consent: plans.summaryConsentAt, updated: cards.updatedAt, reviewer: cards.reviewerId})
    .from(apps).innerJoin(jobs, eq(jobs.id, apps.jobListingId))
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .innerJoin(plans, and(eq(plans.jobListingId, jobs.id), eq(plans.userId, apps.userId)))
    .innerJoin(cards, and(eq(cards.jobListingId, jobs.id), eq(cards.userId, apps.userId)))
    .leftJoin(reviewers, eq(reviewers.id, cards.reviewerId))
    .where(scope).orderBy(desc(cards.updatedAt), cards.reviewerId).limit(6)
  const rows = await read()
  if (!rows.length) return null
  const result = await summarize(rows[0].title, rows.map(({name,evidence}) => ({name,evidence})))
  // The model may take several seconds to start. Discard stale or withdrawn results.
  return JSON.stringify(rows) === JSON.stringify(await read()) ? result : null
}
