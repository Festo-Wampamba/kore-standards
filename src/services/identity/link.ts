import { createHash } from "node:crypto"
import { and, eq, gt, lt, sql } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  IdentityLinkRequestTable as pending, IdentityLinkTable as links,
  IdentitySessionTable as sessions, UserTable as users,
} from "@/drizzle/schema"
import { userIdFor, type ProvisionInput } from "./store"

type Proof = { userId: string; sessionId: string; email: string }
export type VerifiedProfile = ProvisionInput & { state: string; mfa: boolean }
const digest = (state: string) => createHash("sha256").update(state).digest("hex")
const matches = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

export async function isLinked(userId: string) {
  const [link] = await db.select({ id: links.userId }).from(links).where(eq(links.userId, userId))
  return !!link
}

export async function beginLink(proof: Proof, state: string) {
  await db.transaction(async tx => {
    await tx.delete(pending).where(lt(pending.expiresAt, sql`now()`))
    await tx.delete(pending).where(eq(pending.userId, proof.userId))
    await tx.insert(pending).values({
      stateHash: digest(state), userId: proof.userId, clerkSessionId: proof.sessionId,
      expiresAt: new Date(Date.now() + 300_000),
    })
  })
}

// A matching address is an additional check. Both live sessions and a
// server-issued single-use request must be present before any link is made.
export async function completeLink(proof: Proof, profile: VerifiedProfile) {
  if (!profile.mfa || !matches(proof.email, profile.email)) return false
  const subjectKey = userIdFor(profile.issuer, profile.subject)
  return db.transaction(async tx => {
    const [user] = await tx.select().from(users).where(eq(users.id, proof.userId)).for("update")
    if (!user || !matches(user.email, proof.email)) return false
    const [used] = await tx.delete(pending).where(and(
      eq(pending.stateHash, digest(profile.state)), eq(pending.userId, proof.userId),
      eq(pending.clerkSessionId, proof.sessionId), gt(pending.expiresAt, sql`now()`),
    )).returning()
    if (!used) return false
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.id, subjectKey))
    if (existing) return false // Never merge two profiles or their applications.
    const inserted = await tx.insert(links).values({ subjectKey, userId: user.id })
      .onConflictDoNothing().returning()
    return inserted.length === 1
  })
}

export async function unlink(userId: string) {
  await db.transaction(async tx => {
    await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update")
    await tx.delete(pending).where(eq(pending.userId, userId))
    await tx.delete(links).where(eq(links.userId, userId))
    await tx.delete(sessions).where(eq(sessions.userId, userId))
  })
}
