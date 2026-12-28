import { foreignKey, integer, pgTable, primaryKey, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core"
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
