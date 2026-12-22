import { foreignKey, integer, jsonb, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core"
import type { CandidateAttempt, CriterionResult } from "@/features/vetting/types"
import { createdAt, id, updatedAt } from "../schemaHelpers"
import { JobListingApplicationTable as applications } from "./jobListingApplication"

export const InterviewTable = pgTable("interview_attempts", {
  id,
  jobListingId: uuid().notNull(),
  userId: varchar().notNull(),
  version: integer().notNull(),
  status: varchar().$type<CandidateAttempt["status"]>().notNull(),
  consentVersion: varchar().notNull(),
  consentAt: timestamp({ withTimezone: true }).notNull(),
  role: jsonb().$type<{ title: string; description: string; approvedAt: string; experienceLevel: string;
    city: string | null; district: string | null; locationRequirement: string }>().notNull(),
  model: varchar().notNull(),
  rubricVersion: varchar().notNull(),
  questions: jsonb().$type<CandidateAttempt["questions"]>().notNull(),
  answers: jsonb().$type<string[]>().notNull(),
  followUps: jsonb().$type<string[]>().notNull(),
  responses: jsonb().$type<string[]>().notNull(),
  submittedAt: timestamp({ withTimezone: true }),
  scheduledAt: timestamp({ withTimezone: true }),
  instructions: text(),
  scheduledBy: varchar(),
  reviewedAt: timestamp({ withTimezone: true }),
  reviewerId: varchar(),
  evidence: jsonb().$type<CriterionResult[]>(),
  score: integer(),
  decision: varchar().$type<CandidateAttempt["decision"]>(),
  reason: text(),
  feedback: text(),
  createdAt,
  updatedAt,
}, table => [
  unique("interview_attempt_version").on(table.jobListingId, table.userId, table.version),
  foreignKey({
    name: "interview_application_fk",
    columns: [table.jobListingId, table.userId],
    foreignColumns: [applications.jobListingId, applications.userId],
  }).onDelete("cascade"),
])
