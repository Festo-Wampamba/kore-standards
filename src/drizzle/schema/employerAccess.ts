import { jsonb, pgTable, varchar } from "drizzle-orm/pg-core"
import { OrganizationTable } from "./organization"
import type { EmployerSnapshot } from "../../services/identity/employers"

export const EmployerAccessTable = pgTable("employer_access", {
  organizationId: varchar().primaryKey().references(() => OrganizationTable.id, { onDelete: "cascade" }),
  snapshot: jsonb().$type<EmployerSnapshot>().notNull(),
})
