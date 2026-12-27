import { boolean, integer, timestamp, jsonb, pgTable, varchar } from "drizzle-orm/pg-core"
import { OrganizationTable } from "./organization"
import type { EmployerSnapshot } from "../../services/identity/employers"

export const EmployerAccessTable = pgTable("employer_access", {
  organizationId: varchar().primaryKey().references(() => OrganizationTable.id, { onDelete: "cascade" }),
  snapshot: jsonb().$type<EmployerSnapshot>().notNull(),
})

// KORE owns the effective grant. A directory refresh cannot replace it.
export const EmployerSubscriptionTable = pgTable("employer_subscriptions", {
  organizationId: varchar().primaryKey().references(() => OrganizationTable.id, { onDelete: "cascade" }),
  slug: varchar().notNull(),
  features: varchar().array().notNull(),
  enabled: boolean().notNull().default(true),
  expiresAt: timestamp({ withTimezone: true }),
  revision: integer().notNull().default(1),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
})
