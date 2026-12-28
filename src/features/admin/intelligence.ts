import { and, eq, isNotNull, ne } from "drizzle-orm"
import { skillMentions } from "@/features/vetting/skills"

export const applicationStages = ["denied", "applied", "interested", "interviewed", "hired"] as const
export type ApplicationStage = (typeof applicationStages)[number]

export const assessmentOutcomes = ["advance", "retry", "decline", "pending"] as const
export type AssessmentOutcome = (typeof assessmentOutcomes)[number]

export type AssessmentSignal = {
  jobListingId: string
  userId: string
  version: number
  status: string
  decision: "advance" | "retry" | "decline" | null
  submittedAt: Date | null
  updatedAt: Date
}

export type VacancySignal = {
  id: string
  title: string
  description: string
  district: string | null
}

export type ApplicationSignal = {
  jobListingId: string
  stage: ApplicationStage | string | null
}

export type PublicAssessmentSignal = Omit<AssessmentSignal, "userId">

export type AssessmentInsight = {
  vacancyId: string
  version: number
  status: string
  outcome: AssessmentOutcome
}

export type DistrictInsight = {
  district: string
  vacancies: number
  applications: number
  assessments: number
  advances: number
  declines: number
  advanceRate: number | null
}

export type SkillDemand = {
  skill: string
  vacancies: number
  share: number
}

export type TalentIntelligence = {
  stats: {
    publishedVacancies: number
    applications: number
    assessments: number
    assessedApplications: number
    reviewed: number
    pending: number
    advanceRate: number | null
    assessmentCoverage: number
  }
  workload: {
    totalApplications: number
    latestAssessments: number
    pendingReviews: number
    submitted: number
    scheduled: number
    humanRequested: number
    reviewed: number
  }
  outcomes: Record<AssessmentOutcome, number>
  applicationStages: Record<ApplicationStage, number>
  districts: DistrictInsight[]
  skills: SkillDemand[]
}

export function publicAssessmentSignal(row: AssessmentSignal): PublicAssessmentSignal {
  return {
    jobListingId: row.jobListingId,
    version: row.version,
    status: row.status,
    decision: row.decision,
    submittedAt: row.submittedAt,
    updatedAt: row.updatedAt,
  }
}

/**
 * Keep one submitted assessment for each application. Draft attempts are not
 * intelligence signals, even when an old row was accidentally timestamped.
 */
export function latestAssessmentPerApplication(rows: AssessmentSignal[]) {
  const latest = new Map<string, AssessmentSignal>()
  for (const row of rows) {
    if (row.status === "draft" || !row.submittedAt) continue
    const key = `${row.jobListingId}\u0000${row.userId}`
    const current = latest.get(key)
    if (!current || row.version > current.version ||
      (row.version === current.version && row.updatedAt.getTime() > current.updatedAt.getTime())) {
      latest.set(key, row)
    }
  }
  return [...latest.values()].sort((left, right) =>
    left.jobListingId.localeCompare(right.jobListingId) || right.version - left.version ||
    right.updatedAt.getTime() - left.updatedAt.getTime())
}

function outcome(decision: AssessmentSignal["decision"]): AssessmentOutcome {
  return decision === "advance" || decision === "retry" || decision === "decline" ? decision : "pending"
}

function districtName(value: string | null | undefined) {
  const district = value?.trim()
  return district || "Remote / unspecified"
}

function percentage(numerator: number, denominator: number) {
  return denominator > 0 ? Math.round((numerator / denominator) * 100) : null
}

/**
 * Build the admin-facing view from public vacancy signals only. The returned
 * assessment rows deliberately contain no applicant key, name, email, answer,
 * resume or reviewer note.
 */
export function summarizeTalentIntelligence(
  vacancies: VacancySignal[],
  applicationRows: ApplicationSignal[],
  assessmentRows: PublicAssessmentSignal[],
): TalentIntelligence {
  const vacancyById = new Map(vacancies.map(vacancy => [vacancy.id, vacancy]))
  const latestAssessments: AssessmentInsight[] = assessmentRows
    .filter(row => !!row.submittedAt && vacancyById.has(row.jobListingId))
    .map(row => ({
      vacancyId: row.jobListingId,
      version: row.version,
      status: row.status,
      outcome: outcome(row.decision),
    }))

  const outcomes = Object.fromEntries(assessmentOutcomes.map(item => [item, 0])) as Record<AssessmentOutcome, number>
  for (const row of latestAssessments) outcomes[row.outcome] += 1

  const applicationStageCounts = Object.fromEntries(applicationStages.map(item => [item, 0])) as Record<ApplicationStage, number>
  for (const row of applicationRows) {
    if (row.stage && applicationStages.includes(row.stage as ApplicationStage)) {
      applicationStageCounts[row.stage as ApplicationStage] += 1
    }
  }

  const districtMap = new Map<string, DistrictInsight>()
  const districtForVacancy = (jobListingId: string) => districtName(vacancyById.get(jobListingId)?.district)
  for (const vacancy of vacancies) {
    const district = districtName(vacancy.district)
    const row = districtMap.get(district) ?? { district, vacancies: 0, applications: 0, assessments: 0, advances: 0, declines: 0, advanceRate: null }
    row.vacancies += 1
    districtMap.set(district, row)
  }
  for (const application of applicationRows) {
    if (!vacancyById.has(application.jobListingId)) continue
    const row = districtMap.get(districtForVacancy(application.jobListingId))
    if (row) row.applications += 1
  }
  for (const assessment of latestAssessments) {
    const row = districtMap.get(districtForVacancy(assessment.vacancyId))
    if (!row) continue
    row.assessments += 1
    if (assessment.outcome === "advance") row.advances += 1
    if (assessment.outcome === "decline") row.declines += 1
  }
  for (const row of districtMap.values()) {
    row.advanceRate = percentage(row.advances, row.advances + row.declines)
  }
  const districts = [...districtMap.values()].sort((left, right) =>
    right.applications - left.applications || right.assessments - left.assessments ||
    right.vacancies - left.vacancies || left.district.localeCompare(right.district))

  const demand = new Map<string, number>()
  for (const vacancy of vacancies) {
    for (const skill of skillMentions(vacancy.description)) {
      demand.set(skill, (demand.get(skill) ?? 0) + 1)
    }
  }
  const skills = [...demand.entries()]
    .map(([skill, vacanciesMentioning]) => ({
      skill,
      vacancies: vacanciesMentioning,
      share: percentage(vacanciesMentioning, vacancies.length) ?? 0,
    }))
    .sort((left, right) => right.vacancies - left.vacancies || left.skill.localeCompare(right.skill))

  const pending = latestAssessments.filter(row => row.outcome === "pending").length
  const reviewed = latestAssessments.filter(row => row.status === "reviewed").length
  const terminal = outcomes.advance + outcomes.decline
  const advanceRate = percentage(outcomes.advance, terminal)

  return {
    stats: {
      publishedVacancies: vacancies.length,
      applications: applicationRows.length,
      assessments: latestAssessments.length,
      assessedApplications: latestAssessments.length,
      reviewed,
      pending,
      advanceRate,
      assessmentCoverage: percentage(latestAssessments.length, applicationRows.length) ?? 0,
    },
    workload: {
      totalApplications: applicationRows.length,
      latestAssessments: latestAssessments.length,
      pendingReviews: pending,
      submitted: latestAssessments.filter(row => row.status === "submitted").length,
      scheduled: latestAssessments.filter(row => row.status === "scheduled").length,
      humanRequested: latestAssessments.filter(row => row.status === "human").length,
      reviewed,
    },
    outcomes,
    applicationStages: applicationStageCounts,
    districts,
    skills,
  }
}

/**
 * Read aggregate pilot signals after the caller has passed adminIdentity.
 * Database modules are loaded lazily so pure intelligence tests and any page
 * that does not open this tab do not initialize the server environment.
 */
export async function readTalentIntelligence() {
  const [{ db }, schema] = await Promise.all([
    import("@/drizzle/db"),
    import("@/drizzle/schema"),
  ])
  const {
    InterviewTable: attempts,
    JobListingApplicationTable: applications,
    JobListingTable: jobs,
    OrganizationTable: organizations,
  } = schema
  const publicVacancyWhere = () => and(
    eq(jobs.status, "published"),
    isNotNull(jobs.approvedAt),
    isNotNull(organizations.verifiedAt),
  )

  const [vacancies, applicationRows, assessmentRows] = await Promise.all([
    db.select({
      id: jobs.id,
      title: jobs.title,
      description: jobs.description,
      district: jobs.district,
    })
      .from(jobs)
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(publicVacancyWhere()),
    db.select({
      jobListingId: applications.jobListingId,
      stage: applications.stage,
    })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(publicVacancyWhere()),
    db.select({
      jobListingId: attempts.jobListingId,
      userId: attempts.userId,
      version: attempts.version,
      status: attempts.status,
      decision: attempts.decision,
      submittedAt: attempts.submittedAt,
      updatedAt: attempts.updatedAt,
    })
      .from(attempts)
      .innerJoin(jobs, eq(jobs.id, attempts.jobListingId))
      .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
      .where(and(publicVacancyWhere(), isNotNull(attempts.submittedAt), ne(attempts.status, "draft"))),
  ])

  const latest = latestAssessmentPerApplication(assessmentRows)
  const publicAssessments = latest.map(publicAssessmentSignal)
  return summarizeTalentIntelligence(vacancies, applicationRows, publicAssessments)
}
