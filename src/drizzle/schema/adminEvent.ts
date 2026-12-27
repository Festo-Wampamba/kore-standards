import { pgTable, uuid, varchar } from "drizzle-orm/pg-core"
import { createdAt } from "../schemaHelpers"

// Retain a minimal history when a provider removes the underlying account.
export const AdminEventTable = pgTable("admin_events", {
  id: uuid().primaryKey().defaultRandom(),
  actorId: varchar().notNull(),
  action: varchar().notNull(),
  targetId: varchar().notNull(),
  reason: varchar({ length: 200 }).notNull(),
  createdAt,
})
