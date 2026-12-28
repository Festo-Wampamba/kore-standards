import {foreignKey, integer, pgTable, primaryKey, text, timestamp, uuid, varchar} from "drizzle-orm/pg-core"
import {updatedAt} from "../schemaHelpers"
import {HiringEventTable as events} from "./hiring"
import {JobListingApplicationTable as apps} from "./jobListingApplication"
import {UserTable as users} from "./user"

export const PanelCardTable = pgTable("panel_cards", {
  jobListingId:uuid().notNull(), userId:varchar().notNull(),
  reviewerId:varchar().notNull().references(()=>users.id,{onDelete:"cascade"}),
  technical:integer().notNull(), communication:integer().notNull(), problemSolving:integer().notNull(),
  evidence:text().notNull(), recommendation:varchar({enum:["advance","discuss","decline"]}).notNull(),
  updatedAt,
},t=>[
  primaryKey({columns:[t.jobListingId,t.userId,t.reviewerId]}),
  foreignKey({name:"panel_application_fk",columns:[t.jobListingId,t.userId],
    foreignColumns:[apps.jobListingId,apps.userId]}).onDelete("cascade"),
])

export const InterviewRoomTable = pgTable("interview_rooms", {
  jobListingId:uuid().notNull(), userId:varchar().notNull(), version:integer().notNull(),
  expiresAt:timestamp({withTimezone:true}).notNull(),
  offer:text(), answer:text(), prompt:text(), response:text(),
  revision:integer().notNull().default(0),
},t=>[
  primaryKey({columns:[t.jobListingId,t.userId,t.version]}),
  foreignKey({name:"room_confirmed_event_fk",columns:[t.jobListingId,t.userId,t.version],
    foreignColumns:[events.jobListingId,events.userId,events.version]}).onDelete("cascade"),
])
