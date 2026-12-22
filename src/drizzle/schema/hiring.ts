import { foreignKey, integer, pgTable, primaryKey, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core"
import { createdAt } from "../schemaHelpers"
import { JobListingApplicationTable as applications } from "./jobListingApplication"

export const hiringKinds = ["schedule", "cancel", "interviewed", "hired", "denied"] as const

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
