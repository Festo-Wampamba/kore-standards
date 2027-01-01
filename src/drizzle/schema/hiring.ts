import { boolean, foreignKey, integer, pgTable, primaryKey, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core"
import { createdAt } from "../schemaHelpers"
import { JobListingApplicationTable as applications } from "./jobListingApplication"

// Booking replies stay in the same append-only varchar timeline as employer
// changes.  Keeping them as event kinds means old rows need no migration and
// both sides can use the existing per-application version lock.
export const hiringKinds = [
  "schedule", "cancel", "candidate_confirmed", "candidate_change_requested",
  "interviewed", "hired", "denied",
] as const

export const HiringEventTable = pgTable("hiring_events", {
  jobListingId: uuid().notNull(),
  userId: varchar().notNull(),
  version: integer().notNull(),
  actorId: varchar().notNull(),
  kind: varchar({ enum: hiringKinds }).notNull(),
  message: text().notNull(),
  scheduledAt: timestamp({ withTimezone: true }),
  createdAt,
}, table => [
  primaryKey({ columns: [table.jobListingId, table.userId, table.version] }),
  foreignKey({
    name: "hiring_application_fk",
    columns: [table.jobListingId, table.userId],
    foreignColumns: [applications.jobListingId, applications.userId],
  }).onDelete("cascade"),
])

export type HiringEvent = typeof HiringEventTable.$inferSelect

// Only the candidate's offered times are shared. Pool labels stay with the employer.
export const InterviewPlanTable = pgTable("interview_plans", {
  jobListingId: uuid().notNull(),
  userId: varchar().notNull(),
  slots: text().array().notNull().default([]),
  pools: text().array().notNull().default([]),
  summaryConsentAt: timestamp({ withTimezone: true }),
  candidateMail: boolean().notNull().default(false),
  recruiterMailId: varchar(),
  candidateSent: integer().notNull().default(0),
  recruiterSent: integer().notNull().default(0),
  reminded: integer().notNull().default(0),
}, table => [
  primaryKey({ columns: [table.jobListingId, table.userId] }),
  foreignKey({
    name: "interview_plan_application_fk",
    columns: [table.jobListingId, table.userId],
    foreignColumns: [applications.jobListingId, applications.userId],
  }).onDelete("cascade"),
])
