import { customType, index, pgTable, varchar } from "drizzle-orm/pg-core";
import { UserTable } from "./user";
import { createdAt, updatedAt } from "../schemaHelpers";
import { relations } from "drizzle-orm";

export const UserResumeTable = pgTable(
    "user_resumes",
    {
        userId: varchar().primaryKey().references(() => UserTable.id, { onDelete: "cascade" }),
        resumeFileUrl: varchar().notNull(),
        resumeFileKey: varchar().notNull(),
        aiSummary: varchar(),
        summaryState: varchar({ enum: ["idle", "pending", "ready", "unreadable", "failed"] }).notNull().default("idle"),
        createdAt,
        updatedAt,
    }
)

export const userResumeRelations = relations(UserResumeTable, ({ one }) => ({
        user: one(UserTable, {
            fields: [UserResumeTable.userId],
            references: [UserTable.id],
        }),
    }),
)
const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" })

// Separate documents from metadata so ordinary user queries never load PDF bytes.
export const ResumeFileTable = pgTable("resume_files", {
    key: varchar().primaryKey(),
    userId: varchar().notNull().references(() => UserTable.id, { onDelete: "cascade" }),
    content: bytea().notNull(),
    createdAt,
}, table => [index("resume_files_owner_idx").on(table.userId)])
