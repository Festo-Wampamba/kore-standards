import { pgTable, timestamp, varchar, uniqueIndex } from "drizzle-orm/pg-core"
import { createdAt } from "../schemaHelpers"
import { OrganizationTable } from "./organization"
import { UserTable } from "./user"
import { organizationMembershipRoleEnum } from "./organizationMembership"

export const OrganizationInvitationTable = pgTable("organization_invitations", {
  tokenHash: varchar().primaryKey(),
  organizationId: varchar().notNull().references(() => OrganizationTable.id, { onDelete: "cascade" }),
  inviterId: varchar().notNull().references(() => UserTable.id, { onDelete: "cascade" }),
  email: varchar().notNull(),
  role: organizationMembershipRoleEnum().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
  createdAt,
})

// Clerk remains the canonical owner of a linked user's existing KORE records.
export const IdentityLinkTable = pgTable("identity_links", {
  subjectKey: varchar().primaryKey(),
  userId: varchar().notNull().references(() => UserTable.id, { onDelete: "cascade" }),
  createdAt,
}, table => [uniqueIndex("identity_links_user").on(table.userId)])

export const IdentityLinkRequestTable = pgTable("identity_link_requests", {
  stateHash: varchar().primaryKey(),
  userId: varchar().notNull().references(() => UserTable.id, { onDelete: "cascade" }),
  clerkSessionId: varchar().notNull(),
  expiresAt: timestamp({ withTimezone: true }).notNull(),
})
