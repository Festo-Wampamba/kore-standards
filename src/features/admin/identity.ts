import { createHash } from "node:crypto"
import { and, eq, gt, isNull, or, sql } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { IdentityLinkTable as links, IdentitySessionTable as sessions, UserTable as users,
  ZitadelAdminTable as admins } from "@/drizzle/schema"
import { linkingEnabled, trialEnabled } from "@/services/identity/policy"

type Reader = Pick<typeof db, "select">
export type AdminPrincipal = string | { userId: string; token: string }

export async function reservedAdmin(subjectKey: string, email: string) {
  if (!trialEnabled()) return false
  const [row] = await db.select({ id: admins.subjectKey }).from(admins)
    .where(and(eq(admins.subjectKey, subjectKey), eq(admins.email, email.trim().toLowerCase())))
  return !!row
}

export async function protectedAdmin(userId: string, reader: Reader) {
  const [row] = await reader.select({ key: admins.subjectKey }).from(admins)
    .leftJoin(links, eq(links.subjectKey, admins.subjectKey))
    .where(or(eq(admins.subjectKey, userId), eq(links.userId, userId)))
  return !!row
}

// Require the exact MFA login that produced this session, including after
// changes to an appointment, address, link or account suspension.
export async function zitadelAdmin(token: string, reader: Reader = db) {
  if (!trialEnabled() || !token) return null
  const digest = createHash("sha256").update(token).digest("hex")
  const [row] = await reader.select({ userId: users.id }).from(sessions)
    .innerJoin(admins, eq(admins.subjectKey, sessions.mfaSubjectKey))
    .innerJoin(users, eq(users.id, sessions.userId))
    .leftJoin(links, eq(links.subjectKey, admins.subjectKey))
    .where(and(eq(sessions.tokenHash, digest), gt(sessions.expiresAt, sql`now()`),
      gt(sessions.createdAt, admins.createdAt), isNull(users.suspendedAt),
      eq(sql`lower(${users.email})`, admins.email),
      or(eq(users.id, admins.subjectKey), linkingEnabled() ? eq(users.id, links.userId) : undefined)))
  return row?.userId ?? null
}
