import { and, desc, eq, inArray, isNotNull, isNull, ne, or } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  InterviewTable as attempts,
  JobListingApplicationTable as applications,
  JobListingTable as jobs,
  OrganizationTable as orgs,
  UserTable as users,
} from "@/drizzle/schema"
import { independent, type Actor } from "./access"
import {
  reviewDeskCaseStage,
  type ReviewDeskCase,
  type ReviewDeskVacancy,
} from "./desk"

type QueueRow = {
  id: string
  organizationId: string
  title: string
  description: string
  wage: number | null
  wageInterval: "daily" | "monthly" | "yearly" | null
  district: string | null
  city: string | null
  type: "internship" | "part-time" | "full-time" | "contract"
  experienceLevel: "junior" | "mid-level" | "senior"
  locationRequirement: "in-office" | "hybrid" | "remote"
  isFeatured: boolean
  status: "draft" | "published" | "delisted"
  reviewToken: string | null
  reviewRequest: string | null
  requestedBy: string | null
  reviewerId: string | null
  approvedAt: Date | null
  employer: string
}

type AttemptRow = {
  jobId: string
  candidateId: string
  status: string
  scheduledAt: Date | null
  submittedAt: Date | null
  version: number
}

export type ReviewDeskData = {
  vacancies: ReviewDeskVacancy[]
  verification: ReviewDeskVacancy[]
  cases: ReviewDeskCase[]
}

const empty: ReviewDeskData = { vacancies: [], verification: [], cases: [] }

/**
 * Read the review desk through one narrow, server-side scope. Pending
 * verification requests are intentionally separate from assigned reviewer
 * vacancies: a verifier needs the former controls, while reviewer workload is
 * only ever built from jobs assigned to the current reviewer.
 */
export async function loadReviewDesk(
  a: Actor,
  now = new Date(),
): Promise<ReviewDeskData> {
  if (!a.verifier && !a.reviewer) return empty

  const scopes = []
  if (a.verifier) {
    scopes.push(and(
      isNotNull(jobs.reviewToken),
      ne(jobs.requestedBy, a.userId),
    ))
  }
  if (a.reviewer) {
    scopes.push(and(
      eq(jobs.reviewerId, a.userId),
      isNotNull(jobs.approvedAt),
      isNotNull(orgs.verifiedAt),
      // A vacancy in draft state is not an assigned reviewer case. This also
      // keeps an accidental/manual assignment from exposing unpublished work.
      ne(jobs.status, "draft"),
    ))
  }
  if (!scopes.length) return empty

  const queue = await db.select({
    id: jobs.id,
    organizationId: jobs.organizationId,
    title: jobs.title,
    description: jobs.description,
    wage: jobs.wage,
    wageInterval: jobs.wageInterval,
    district: jobs.district,
    city: jobs.city,
    type: jobs.type,
    experienceLevel: jobs.experienceLevel,
    locationRequirement: jobs.locationRequirement,
    isFeatured: jobs.isFeatured,
    status: jobs.status,
    reviewToken: jobs.reviewToken,
    reviewRequest: jobs.reviewRequest,
    requestedBy: jobs.requestedBy,
    reviewerId: jobs.reviewerId,
    approvedAt: jobs.approvedAt,
    employer: orgs.name,
  }).from(jobs)
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .where(or(...scopes))
    .orderBy(desc(jobs.updatedAt), desc(jobs.id))

  // Do not derive a title, employer, count, or candidate query until every
  // organization has passed the independent-employer check for this actor.
  const independentQueue = (await Promise.all(queue.map(async row => ({
    row,
    allowed: await independent(row.organizationId, a.userId),
  })))).filter(item => item.allowed).map(item => item.row)

  const toVacancy = (row: QueueRow, verificationRequest: boolean): ReviewDeskVacancy => ({
    id: row.id,
    title: row.title,
    employer: row.employer,
    organizationId: row.organizationId,
    status: row.status,
    description: row.description,
    wage: row.wage,
    wageInterval: row.wageInterval,
    district: row.district,
    city: row.city,
    type: row.type,
    experienceLevel: row.experienceLevel,
    locationRequirement: row.locationRequirement,
    isFeatured: row.isFeatured,
    reviewToken: row.reviewToken,
    reviewRequest: row.reviewRequest,
    reviewerId: row.reviewerId,
    verificationRequest,
  })

  const verification = independentQueue
    .filter(row => a.verifier && !!row.reviewToken && row.requestedBy !== a.userId)
    .map(row => toVacancy(row, true))
  const vacancies = independentQueue
    .filter(row => a.reviewer && row.reviewerId === a.userId && row.status !== "draft" && !!row.approvedAt)
    .map(row => toVacancy(row, false))

  // Candidate metadata is fetched only after the vacancy-level independence
  // gate. It deliberately omits answers, follow-ups, evidence and drafts.
  const reviewerJobIds = vacancies.map(row => row.id)
  if (!reviewerJobIds.length) return { vacancies, verification, cases: [] }

  const candidateRows = await db.select({
    jobId: applications.jobListingId,
    candidateId: applications.userId,
    candidateName: users.name,
  }).from(applications)
    .innerJoin(users, eq(users.id, applications.userId))
    .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
    .innerJoin(orgs, eq(orgs.id, jobs.organizationId))
    .where(and(
      inArray(applications.jobListingId, reviewerJobIds),
      eq(jobs.reviewerId, a.userId),
      isNotNull(jobs.approvedAt),
      isNotNull(orgs.verifiedAt),
      ne(jobs.status, "draft"),
      eq(applications.stage, "applied"),
      isNull(applications.introducedAt),
      isNull(applications.reviewedBy),
      ne(applications.userId, a.userId),
    ))

  if (!candidateRows.length) return { vacancies, verification, cases: [] }

  const candidateIds = candidateRows.map(row => row.candidateId)
  const attemptRows = await db.select({
    jobId: attempts.jobListingId,
    candidateId: attempts.userId,
    status: attempts.status,
    scheduledAt: attempts.scheduledAt,
    submittedAt: attempts.submittedAt,
    version: attempts.version,
  }).from(attempts)
    .where(and(
      inArray(attempts.jobListingId, reviewerJobIds),
      inArray(attempts.userId, candidateIds),
      isNotNull(attempts.submittedAt),
      ne(attempts.status, "draft"),
    ))
    .orderBy(desc(attempts.version))

  const latestAttempts = new Map<string, AttemptRow>()
  for (const row of attemptRows) {
    const key = `${row.jobId}:${row.candidateId}`
    if (!latestAttempts.has(key)) latestAttempts.set(key, row)
  }
  const vacanciesById = new Map(vacancies.map(row => [row.id, row]))

  const cases = candidateRows.map(row => {
    const attempt = latestAttempts.get(`${row.jobId}:${row.candidateId}`)
    const vacancy = vacanciesById.get(row.jobId)
    // The candidate query and reviewerJobIds are both constrained above; the
    // guard makes that invariant explicit if the query changes later.
    if (!vacancy) return null
    return {
      id: `${row.jobId}:${row.candidateId}`,
      jobId: row.jobId,
      vacancy: vacancy.title,
      employer: vacancy.employer,
      candidateId: row.candidateId,
      candidateName: row.candidateName,
      stage: reviewDeskCaseStage(attempt ?? {}, now),
      scheduledAt: attempt?.scheduledAt ?? null,
      submittedAt: attempt?.submittedAt ?? null,
    } satisfies ReviewDeskCase
  }).filter((row): row is ReviewDeskCase => row !== null)

  return { vacancies, verification, cases }
}
