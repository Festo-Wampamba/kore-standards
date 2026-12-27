import { and, eq, lte } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  IdentityLinkRequestTable as pending, IdentityLinkTable as links,
  IdentitySessionTable as sessions, UserTable as users, ZitadelAdminTable as admins,
} from "@/drizzle/schema"
import type { LifecycleEvent } from "./events"
import { issuer } from "./policy"
import { userIdFor } from "./store"

export async function revokeTrialSessions(userId: string, through?: Date) {
  await db.transaction(async tx => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update")
    await tx.delete(sessions).where(and(eq(sessions.userId, userId),
      through && lte(sessions.createdAt, through)))
    if (!through) await tx.delete(pending).where(eq(pending.userId, userId))
  })
}

// Match the affected aggregate, never the administrator who performed the action.
// Keep the applicant, hiring records and Clerk membership intact.
export async function applyLifecycleEvent(event: LifecycleEvent) {
  const key = userIdFor(issuer, event.aggregateID)
  const removed = event.event_type === "user.removed"
  const through = new Date(event.created_at)
  await db.transaction(async tx => {
    if (removed) await tx.delete(admins).where(eq(admins.subjectKey, key))
    const [link] = await tx.select().from(links).where(eq(links.subjectKey, key))
    const userId = link?.userId ?? key
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update")
    if (link) {
      const [current] = await tx.select().from(links).where(eq(links.userId, userId))
      if (current?.subjectKey !== key) return
      if (removed) await tx.delete(links).where(eq(links.subjectKey, key))
    }
    // A delayed lock notification must not sign out a subsequent fresh login.
    await tx.delete(sessions).where(and(eq(sessions.userId, userId),
      removed ? undefined : lte(sessions.createdAt, through)))
  })
}
