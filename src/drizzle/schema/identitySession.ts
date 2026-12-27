import { relations } from "drizzle-orm"
import { pgTable, timestamp, varchar } from "drizzle-orm/pg-core"
import { createdAt } from "../schemaHelpers"
import { OrganizationTable } from "./organization"
import { UserTable } from "./user"

export const IdentitySessionTable = pgTable("identity_sessions", {
  tokenHash: varchar().primaryKey(),
  mfaSubjectKey: varchar(),
  userId: varchar().notNull().references(() => UserTable.id, { onDelete: "cascade" }),
  organizationId: varchar().references(() => OrganizationTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt,
})

export const identitySessionRelations = relations(IdentitySessionTable, ({ one }) => ({
  user: one(UserTable, {
    fields: [IdentitySessionTable.userId],
    references: [UserTable.id],
  }),
  organization: one(OrganizationTable, {
    fields: [IdentitySessionTable.organizationId],
    references: [OrganizationTable.id],
  }),
}))
