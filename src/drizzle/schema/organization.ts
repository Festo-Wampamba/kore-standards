import { pgTable, timestamp, varchar } from "drizzle-orm/pg-core";
import { createdAt, updatedAt } from "../schemaHelpers";
import { relations } from "drizzle-orm";
import { JobListingTable } from "./jobListing";
import { OrganizationUserSettingsTable } from "./organizationUserSettings";
import { OrganizationMembershipTable } from "./organizationMembership";

export const OrganizationTable = pgTable("organizations", {
    id: varchar().primaryKey(),
    name: varchar().notNull(),
    imageUrl: varchar(),
    verifiedAt: timestamp({ withTimezone: true }),
    verifiedBy: varchar(),
    createdAt,
    updatedAt,
})

export const organizationRelations = relations(
    OrganizationTable,
    ({ many }) => ({
        jobListings: many(JobListingTable),
        OrganizationUserSettings: many(OrganizationUserSettingsTable),
        memberships: many(OrganizationMembershipTable),
    })
)
