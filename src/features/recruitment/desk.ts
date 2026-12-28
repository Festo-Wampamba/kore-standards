export const reviewDeskStages = [
  "all",
  "new",
  "submitted",
  "scheduled",
  "due",
  "reviewed",
] as const

export type ReviewDeskStage = (typeof reviewDeskStages)[number]
export type ReviewDeskCaseStage = Exclude<ReviewDeskStage, "all">

export type ReviewDeskFilters = {
  query: string
  stage: ReviewDeskStage
  vacancy: string
}

export type ReviewDeskCase = {
  id: string
  jobId: string
  vacancy: string
  employer: string
  candidateId: string
  candidateName: string
  stage: ReviewDeskCaseStage
  scheduledAt: Date | null
  submittedAt: Date | null
}

export type ReviewDeskVacancy = {
  id: string
  title: string
  employer: string
  organizationId: string
  status: "draft" | "published" | "delisted"
  description: string
  wage: number | null
  wageInterval: "daily" | "monthly" | "yearly" | null
  district: string | null
  city: string | null
  type: "internship" | "part-time" | "full-time" | "contract"
  experienceLevel: "junior" | "mid-level" | "senior"
  locationRequirement: "in-office" | "hybrid" | "remote"
  isFeatured: boolean
  reviewToken: string | null
  reviewRequest: string | null
  reviewerId: string | null
  verificationRequest: boolean
}

export type ReviewDeskSummary = {
  cases: number
  scheduled: number
  due: number
  vacancies: number
}

export type ReviewDeskStageInput = {
  status?: string | null
  scheduledAt?: Date | null
}

const stageSet = new Set<string>(reviewDeskStages)

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? ""
}

/**
 * Keep the URL state small and predictable. Invalid values intentionally fall
 * back to the complete assigned queue instead of widening the data scope.
 */
export function parseReviewDeskFilters(
  values: Record<string, string | string[] | undefined>,
): ReviewDeskFilters {
  const requestedStage = first(values.stage).trim().toLowerCase()
  const due = first(values.due).trim().toLowerCase()
  const stage = due === "1" || due === "true"
    ? "due"
    : stageSet.has(requestedStage)
      ? requestedStage as ReviewDeskStage
      : "all"

  return {
    query: first(values.q).trim().slice(0, 120),
    stage,
    vacancy: first(values.vacancy).trim().slice(0, 255),
  }
}

export function reviewDeskCaseStage(
  input: ReviewDeskStageInput,
  now = new Date(),
): ReviewDeskCaseStage {
  // Draft attempts are not reviewer work. The data layer excludes them; this
  // defensive fallback avoids ever labelling one as ready or scheduled.
  if (!input.status || input.status === "draft") return "new"
  if (input.status === "scheduled") {
    return input.scheduledAt && input.scheduledAt.getTime() <= now.getTime()
      ? "due"
      : "scheduled"
  }
  if (input.status === "reviewed") return "reviewed"
  return "submitted"
}

export function reviewDeskStageLabel(stage: ReviewDeskStage | ReviewDeskCaseStage): string {
  switch (stage) {
    case "all": return "All assigned"
    case "new": return "Awaiting submission"
    case "submitted": return "Ready to schedule"
    case "scheduled": return "Scheduled"
    case "due": return "Due in Kampala"
    case "reviewed": return "Reviewed · retry pending"
  }
}

export function reviewDeskCaseLabel(stage: ReviewDeskCaseStage): string {
  switch (stage) {
    case "new": return "New application"
    case "submitted": return "Ready to schedule"
    case "scheduled": return "Interview scheduled"
    case "due": return "Interview due"
    case "reviewed": return "Retry pending"
  }
}

function normalise(value: string): string {
  return value.trim().toLocaleLowerCase()
}

export function filterReviewDeskCases(
  cases: ReviewDeskCase[],
  filters: ReviewDeskFilters,
): ReviewDeskCase[] {
  const query = normalise(filters.query)
  return cases.filter(item => {
    if (filters.vacancy && item.jobId !== filters.vacancy) return false
    if (filters.stage !== "all" && item.stage !== filters.stage) return false
    if (!query) return true
    return [item.candidateName, item.vacancy, item.employer]
      .some(value => normalise(value).includes(query))
  })
}

export function filterReviewDeskVacancies(
  vacancies: ReviewDeskVacancy[],
  cases: ReviewDeskCase[],
  filters: ReviewDeskFilters,
): ReviewDeskVacancy[] {
  const matchingCaseIds = new Set(filterReviewDeskCases(cases, filters).map(item => item.jobId))
  const query = normalise(filters.query)
  return vacancies.filter(vacancy => {
    if (filters.vacancy && vacancy.id !== filters.vacancy) return false
    if (filters.stage !== "all" && !matchingCaseIds.has(vacancy.id)) return false
    if (!query) return true
    return normalise(vacancy.title).includes(query)
      || normalise(vacancy.employer).includes(query)
      || matchingCaseIds.has(vacancy.id)
  })
}

export function summarizeReviewDesk(
  cases: ReviewDeskCase[],
  vacancies: ReviewDeskVacancy[],
): ReviewDeskSummary {
  return {
    cases: cases.length,
    scheduled: cases.filter(item => item.stage === "scheduled").length,
    due: cases.filter(item => item.stage === "due").length,
    vacancies: vacancies.length,
  }
}

export function formatKampalaDate(value: Date | null): string {
  if (!value) return ""
  return value.toLocaleString("en-UG", {
    timeZone: "Africa/Kampala",
    dateStyle: "medium",
    timeStyle: "short",
  }) + " EAT"
}
