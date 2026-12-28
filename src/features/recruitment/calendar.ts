import { createHash } from "node:crypto"
import { and, eq, isNotNull } from "drizzle-orm"
import type { Actor } from "./access"
import type { HiringEvent } from "@/drizzle/schema"

const EAT_TIME_ZONE = "Africa/Kampala"
const EVENT_DURATION_MS = 30 * 60_000
const UID_DOMAIN = "calendar.kore-standards"

export type CalendarTimelineEvent = Pick<
  HiringEvent,
  "kind" | "scheduledAt" | "version" | "createdAt" | "message"
>

export type InterviewCalendarBooking = {
  jobId: string
  candidateId: string
  title: string
  scheduledAt: Date
  version: number
  updatedAt: Date
  instructions: string
}

function validIdentifier(value: string | null | undefined): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 255 &&
    !/[\u0000-\u001f\u007f]/.test(value)
}

/**
 * RFC 5545 TEXT escaping. In particular, a note cannot inject a new calendar
 * property by supplying a newline, comma, semicolon, or backslash.
 */
export function escapeIcsText(value: string): string {
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
}

/** Format an instant as an RFC 5545 UTC date-time value. */
export function formatIcsDate(value: Date): string {
  if (!(value instanceof Date) || !Number.isFinite(value.getTime())) {
    throw new TypeError("Calendar dates must be valid Date values.")
  }
  return value.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")
}

/**
 * Keep an ICS line within the 75-octet folding limit without splitting a
 * multi-byte UTF-8 character. Continuation lines begin with one space.
 */
export function foldIcsLine(line: string): string {
  const parts: string[] = []
  let current = ""
  let width = 0
  let limit = 75
  for (const character of Array.from(line)) {
    const bytes = new TextEncoder().encode(character).length
    if (current && width + bytes > limit) {
      parts.push(current)
      current = " "
      width = 1
      limit = 75
    }
    current += character
    width += bytes
  }
  if (current || parts.length === 0) parts.push(current)
  return parts.join("\r\n")
}

function stableDigest(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex").slice(0, 32)
}

/**
 * Stable across candidate replies and downloads. The appointment version is
 * deliberately represented by SEQUENCE, so a reschedule updates one event
 * instead of leaving duplicate events in a calendar client.
 */
export function interviewCalendarUid(jobId: string, candidateId: string): string {
  return `${stableDigest(`${jobId}\u0000${candidateId}`)}@${UID_DOMAIN}`
}

export function interviewCalendarEnd(scheduledAt: Date): Date {
  return new Date(scheduledAt.getTime() + EVENT_DURATION_MS)
}

export type CalendarDocumentInput = {
  jobId: string
  candidateId: string
  title: string
  scheduledAt: Date
  version: number
  updatedAt?: Date
  instructions?: string | null
}

/**
 * Build a single, private appointment. No candidate identity, internal notes,
 * actor IDs, or organization IDs are written to the downloadable document.
 */
export function buildInterviewCalendar(input: CalendarDocumentInput): string {
  if (!validIdentifier(input.jobId) || !validIdentifier(input.candidateId)) {
    throw new TypeError("Calendar identities must be non-empty safe strings.")
  }
  if (!Number.isInteger(input.version) || input.version < 0) {
    throw new TypeError("Calendar version must be a non-negative integer.")
  }
  const start = input.scheduledAt
  const end = interviewCalendarEnd(start)
  const stamp = input.updatedAt ?? start
  const instructions = input.instructions?.trim() ?? ""
  const description = [
    "KORE Standards interview.",
    "Time zone: East Africa Time (Africa/Kampala).",
    instructions,
  ].filter(Boolean).join("\n")
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//KORE Standards//Interview Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-TIMEZONE:${EAT_TIME_ZONE}`,
    "BEGIN:VEVENT",
    `UID:${interviewCalendarUid(input.jobId, input.candidateId)}`,
    `DTSTAMP:${formatIcsDate(stamp)}`,
    `LAST-MODIFIED:${formatIcsDate(stamp)}`,
    `SEQUENCE:${input.version}`,
    `DTSTART:${formatIcsDate(start)}`,
    `DTEND:${formatIcsDate(end)}`,
    "STATUS:CONFIRMED",
    "TRANSP:OPAQUE",
    `SUMMARY:${escapeIcsText(`Interview: ${input.title}`)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
  return lines.map(foldIcsLine).join("\r\n") + "\r\n"
}

function googleDate(value: Date): string {
  return formatIcsDate(value)
}

export type GoogleCalendarInput = {
  scheduledAt: Date
  title?: string
}

/** Build a Google Calendar template URL without carrying private booking data. */
export function googleCalendarUrl(input: GoogleCalendarInput): string {
  const title = input.title?.trim() || "KORE Standards interview"
  const start = googleDate(input.scheduledAt)
  const end = googleDate(interviewCalendarEnd(input.scheduledAt))
  const query = new URLSearchParams({
    action: "TEMPLATE",
    text: title,
    dates: `${start}/${end}`,
    ctz: EAT_TIME_ZONE,
    details: "KORE Standards interview · East Africa Time (Africa/Kampala).",
  })
  return `https://calendar.google.com/calendar/render?${query.toString()}`
}

type WorkflowEvent = CalendarTimelineEvent & { userId?: string }

function appointmentDetails(
  events: readonly WorkflowEvent[],
  resolveAppointment: (events: readonly Pick<HiringEvent, "kind" | "scheduledAt">[]) => Date | null,
): {
  scheduledAt: Date
  version: number
  updatedAt: Date
  instructions: string
} | null {
  const scheduledAt = resolveAppointment(events)
  if (!scheduledAt) return null
  const latest = events[0]
  if (!latest) return null
  const scheduled = events.find(event => event.kind === "schedule" &&
    event.scheduledAt?.getTime() === scheduledAt.getTime()) ??
    events.find(event => event.kind === "schedule" && event.scheduledAt)
  if (!scheduled) return null
  return {
    scheduledAt,
    version: latest.version,
    updatedAt: latest.createdAt,
    instructions: scheduled.message,
  }
}

/**
 * Read one active booking through the same candidate/employer workflow
 * boundaries used by the recruitment pages. Returning null for both an
 * unauthorized request and a missing booking avoids leaking booking metadata.
 */
export async function interviewCalendarBooking(
  a: Actor,
  jobId: string,
  candidateId: string,
): Promise<InterviewCalendarBooking | null> {
  if (!validIdentifier(jobId) || !validIdentifier(candidateId)) return null
  if (a.userId !== candidateId && !a.stage && !a.rate) return null

  // Keep the pure calendar formatter usable by static/UI tests and clients
  // without loading database credentials until an authenticated lookup occurs.
  const [{ db }, schema, workflow] = await Promise.all([
    import("@/drizzle/db"),
    import("@/drizzle/schema"),
    import("./workflow"),
  ])
  const {
    JobListingApplicationTable: applications,
    JobListingTable: jobs,
    OrganizationTable: organizations,
  } = schema

  let events: WorkflowEvent[]
  if (a.userId === candidateId) {
    events = await workflow.candidateUpdates(candidateId, jobId)
  } else {
    events = (await workflow.employerHistory(a, jobId))
      .filter(({ event }) => event.userId === candidateId)
      .map(({ event }) => event)
  }
  if (!events.length) return null

  const appointment = appointmentDetails(events, workflow.activeAppointment)
  if (!appointment) return null

  const [context] = await db.select({
    title: jobs.title,
  }).from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
    .innerJoin(organizations, eq(organizations.id, jobs.organizationId))
    .where(and(
      eq(applications.jobListingId, jobId),
      eq(applications.userId, candidateId),
      isNotNull(applications.introducedAt),
      isNotNull(jobs.approvedAt),
      isNotNull(organizations.verifiedAt),
    ))
    .limit(1)
  if (!context) return null

  return {
    jobId,
    candidateId,
    title: context.title,
    ...appointment,
  }
}
