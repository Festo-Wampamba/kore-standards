import { relations } from "drizzle-orm"
import { pgEnum, pgTable, primaryKey, varchar } from "drizzle-orm/pg-core"
import { createdAt, updatedAt } from "../schemaHelpers"
import { OrganizationTable } from "./organization"
import { UserTable } from "./user"

export const organizationMembershipRoles = ["owner", "reviewer"] as const
export type OrganizationMembershipRole = (typeof organizationMembershipRoles)[number]
export const organizationMembershipRoleEnum = pgEnum(
  "organization_membership_role",
  organizationMembershipRoles,
)

export const OrganizationMembershipTable = pgTable(
  "organization_memberships",
  {
    userId: varchar().notNull().references(() => UserTable.id, { onDelete: "cascade" }),
    organizationId: varchar().notNull().references(() => OrganizationTable.id, { onDelete: "cascade" }),
    role: organizationMembershipRoleEnum().notNull(),
    importedPermissions: varchar().array(),
    createdAt,
    updatedAt,
  },
  table => [primaryKey({ columns: [table.userId, table.organizationId] })],
)

export const organizationMembershipRelations = relations(
  OrganizationMembershipTable,
  ({ one }) => ({
    user: one(UserTable, {
      fields: [OrganizationMembershipTable.userId],
      references: [UserTable.id],
    }),
    organization: one(OrganizationTable, {
      fields: [OrganizationMembershipTable.organizationId],
      references: [OrganizationTable.id],
    }),
  }),
)
