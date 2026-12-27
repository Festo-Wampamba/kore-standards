import { pgTable, varchar } from "drizzle-orm/pg-core"
import { createdAt } from "../schemaHelpers"

// Pin the issuer + subject key. The email alone never authorizes sign-in.
export const ZitadelAdminTable = pgTable("zitadel_admins", {
  subjectKey: varchar().primaryKey(),
  email: varchar().notNull().unique(),
  createdAt,
})
