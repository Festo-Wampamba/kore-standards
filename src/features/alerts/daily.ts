import type { AlertEmail, AlertSender } from "./sender"

export type PublishedJobAlert = {
  id: string
  title: string
  description: string
  city: string | null
  district: string | null
  postedAt: Date | null
}

export type CandidateAlertRecipient = {
  userId: string
  email: string
  name: string | null
  optIn: boolean
  aiPrompt: string | null
}

export type EmployerAlertRecipient = {
  userId: string
  email: string
  name: string | null
  organizationId: string
  organizationName: string
  optIn: boolean
  minimumRating: number | null
}

export type IntroducedApplicationAlert = {
  jobListingId: string
  jobTitle: string
  organizationId: string
  organizationName: string
  introducedAt: Date | null
  rating: number | null
  approvedAt: Date | null
  organizationVerifiedAt: Date | null
}

export type MembershipChecker = (userId: string, organizationId: string) => Promise<boolean>

export type DailyAlertsInput = {
  now?: Date
  jobs: readonly PublishedJobAlert[]
  candidates: readonly CandidateAlertRecipient[]
  employers: readonly EmployerAlertRecipient[]
  applications: readonly IntroducedApplicationAlert[]
  sender: AlertSender
  appUrl?: string
  membershipChecker?: MembershipChecker
  enabled?: boolean
}

export type DailyAlertsResult = {
  candidateEmails: number
  employerEmails: number
  skippedUnverifiedMemberships: number
}

export function parseAlertKeywords(aiPrompt: string | null | undefined): string[] {
  return (aiPrompt ?? "")
    .split(",")
    .map(keyword => keyword.trim().toLocaleLowerCase())
    .filter(Boolean)
}

export function jobMatchesAlert(job: PublishedJobAlert, aiPrompt: string | null | undefined): boolean {
  const keywords = parseAlertKeywords(aiPrompt)
  if (keywords.length === 0) return true

  const searchable = [job.title, job.description, job.city, job.district]
    .filter((value): value is string => value != null)
    .join(" ")
    .toLocaleLowerCase()

  return keywords.some(keyword => searchable.includes(keyword))
}

function isInWindow(value: Date | null, since: Date, now: Date): boolean {
  // Use a half-open interval so a record belongs to exactly one adjacent run.
  return value != null && value >= since && value < now
}

function validMinimumRating(value: number | null): value is number | null {
  return value == null || (Number.isInteger(value) && value >= 1 && value <= 5)
}

function buildUrl(appUrl: string | undefined, path: string): string {
  if (!appUrl) return path
  try {
    return new URL(path, appUrl.endsWith("/") ? appUrl : `${appUrl}/`).toString()
  } catch {
    return path
  }
}

function kampalaDay(now: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Kampala",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)
  const get = (type: string) => parts.find(part => part.type === type)?.value ?? "00"
  return `${get("year")}-${get("month")}-${get("day")}`
}

function candidateEmail(
  recipient: CandidateAlertRecipient,
  jobs: readonly PublishedJobAlert[],
  appUrl: string | undefined,
  day: string,
): AlertEmail {
  const greeting = recipient.name?.trim() ? `Hi ${recipient.name.trim()},` : "Hi,"
  const lines = jobs.map(job => {
    const location = [job.city, job.district].filter(Boolean).join(", ")
    const suffix = location ? ` (${location})` : ""
    return `- ${job.title}${suffix}: ${buildUrl(appUrl, `/job-listings/${job.id}`)}`
  })

  return {
    idempotencyKey: `daily-alerts:candidate:${recipient.userId}:${day}`,
    to: recipient.email,
    subject: "New jobs matching your alert",
    text: [greeting, "", "New published jobs match your alert:", ...lines, ""].join("\n"),
  }
}

function employerEmail(
  recipient: EmployerAlertRecipient,
  applications: readonly IntroducedApplicationAlert[],
  appUrl: string | undefined,
  day: string,
): AlertEmail {
  const greeting = recipient.name?.trim() ? `Hi ${recipient.name.trim()},` : "Hi,"
  const lines = applications.map(application =>
    `- ${application.jobTitle}: ${buildUrl(appUrl, `/employer/job-listings/${application.jobListingId}`)}`,
  )

  return {
    idempotencyKey: `daily-alerts:employer:${recipient.organizationId}:${recipient.userId}:${day}`,
    to: recipient.email,
    subject: "New candidate introductions",
    text: [
      greeting,
      "",
      `New candidate introductions are available for ${recipient.organizationName}:`,
      ...lines,
      "",
      "Sign in to review the introductions.",
    ].join("\n"),
  }
}

/**
 * Applies all alert policy to already-fetched rows, then hands messages to an
 * injected sender. Keeping this layer data-only makes the policy testable
 * without a database, Clerk, Resend, or any other third-party call.
 */
export async function runDailyAlerts(input: DailyAlertsInput): Promise<DailyAlertsResult> {
  if (input.enabled === false) {
    return { candidateEmails: 0, employerEmails: 0, skippedUnverifiedMemberships: 0 }
  }

  const now = input.now ?? new Date()
  const since = new Date(now.getTime() - 24 * 60 * 60 * 1000)
  const day = kampalaDay(now)
  let candidateEmails = 0
  let employerEmails = 0
  let skippedUnverifiedMemberships = 0

  for (const recipient of input.candidates) {
    if (!recipient.optIn || !recipient.email) continue
    const jobs = input.jobs.filter(job =>
      isInWindow(job.postedAt, since, now) && jobMatchesAlert(job, recipient.aiPrompt),
    )
    if (jobs.length === 0) continue
    const delivered = await input.sender.send(candidateEmail(recipient, jobs, input.appUrl, day))
    if (delivered !== false) candidateEmails += 1
  }

  const membershipChecker = input.membershipChecker ?? (async () => false)
  for (const recipient of input.employers) {
    if (!recipient.optIn || !recipient.email || !validMinimumRating(recipient.minimumRating)) continue

    const applications = input.applications.filter(application => {
      if (application.organizationId !== recipient.organizationId) return false
      if (!isInWindow(application.introducedAt, since, now)) return false
      if (application.approvedAt == null || application.organizationVerifiedAt == null) return false
      if (recipient.minimumRating == null) return true
      return application.rating != null && application.rating >= recipient.minimumRating
    })

    const uniqueApplications = [...new Map(applications.map(application =>
      [application.jobListingId, application],
    )).values()]
    if (uniqueApplications.length === 0) continue

    if (!await membershipChecker(recipient.userId, recipient.organizationId)) {
      skippedUnverifiedMemberships += 1
      continue
    }

    const delivered = await input.sender.send(employerEmail(recipient, uniqueApplications, input.appUrl, day))
    if (delivered !== false) employerEmails += 1
  }

  return { candidateEmails, employerEmails, skippedUnverifiedMemberships }
}
