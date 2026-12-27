import { createHash, randomBytes, randomUUID } from "node:crypto"
import { and, asc, eq, gt, sql } from "drizzle-orm"
import { canProvision, linkingEnabled } from "./policy"
import { localGrant } from "./grant"
import { employerMembers, verifiedMember } from "./employers"
import { db } from "@/drizzle/db"
import {
  EmployerAccessTable,
  IdentityLinkTable,
  IdentitySessionTable,
  OrganizationMembershipTable,
  OrganizationTable,
  UserNotificationSettingsTable,
  UserTable,
} from "@/drizzle/schema"

const SESSION_LIFETIME_MS = 60 * 60 * 1000

export type ProvisionInput = {
  issuer: string
  subject: string
  email: string
  name: string
}

type EmployerAccess = Pick<NonNullable<Awaited<ReturnType<typeof localGrant>>>, "features" | "plan"> & { permissions: string[] }

async function migratedAccess(userId: string, orgId: string, role: string) {
  const key = process.env.CLERK_SECRET_KEY
  if (!linkingEnabled() || !key?.startsWith("sk_test_")) return null
  const [saved] = await db.select({ snapshot: EmployerAccessTable.snapshot }).from(EmployerAccessTable)
    .innerJoin(IdentityLinkTable, eq(IdentityLinkTable.userId, userId))
    .where(eq(EmployerAccessTable.organizationId, orgId))
  if (!saved) return null
  try {
    const members = await employerMembers(orgId, async path => {
      const response = await fetch("https://api.clerk.com/v1/" + path, {
        headers: { Authorization: "Bearer " + key }, cache: "no-store",
        redirect: "error", signal: AbortSignal.timeout(5000),
      })
      if (!response.ok) throw invalidSession()
      return response.json()
    })
    const access = verifiedMember(saved.snapshot.members, members, userId, role)
    if (!access) return null
    const grant = await localGrant(orgId)
    return grant && { plan: grant.plan, features: grant.features, permissions: access.permissions }
  } catch {
    return null
  }
}

export type IdentitySession = Partial<EmployerAccess> & {
  userId: string
  name: string
  orgId: string | null
  orgName: string | null
  role: "owner" | "reviewer" | null
}

export type IdentityOrganization = {
  id: string
  name: string
  role: "owner" | "reviewer"
}

function requireText(value: string, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new Error(`Invalid ${field}`)
  }
  return value.trim()
}

export function userIdFor(issuer: string, subject: string): string {
  // The issuer and subject are the only trusted identity inputs.  Do not use
  // an email address as an account key: Clerk users must never be auto-linked.
  const digest = createHash("sha256").update(JSON.stringify([issuer, subject])).digest("hex")
  return `zitadel_${digest}`
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

function invalidSession(): Error {
  return new Error("Invalid or expired session")
}

/**
 * Provision a ZITADEL-backed application user without linking an existing
 * account by email.  The caller is responsible for validating the provider's
 * email verification claim before calling this function.
 */
export async function provision({ issuer, subject, email, name }: ProvisionInput): Promise<string> {
  const safeIssuer = requireText(issuer, "issuer")
  const safeSubject = requireText(subject, "subject")
  const safeEmail = requireText(email, "email")
  const safeName = requireText(name, "name")
  const userId = userIdFor(safeIssuer, safeSubject)

  return db.transaction(async tx => {
    const [byId] = await tx
      .select({ id: UserTable.id, email: UserTable.email })
      .from(UserTable)
      .where(eq(UserTable.id, userId))
      .for("update")

    // Email comparison is case-insensitive even though the legacy users table
    // has a case-sensitive unique constraint.  This keeps provisioning fail
    // closed for existing Clerk accounts and for differently-cased emails.
    const [byEmail] = await tx
      .select({ id: UserTable.id, email: UserTable.email })
      .from(UserTable)
      .where(sql`lower(${UserTable.email}) = lower(${safeEmail})`)
      .for("update")

    if (byEmail && byEmail.id !== userId) {
      throw new Error("An account with this email already exists")
    }

    if (byId) {
      // The issuer and subject identify the account. Only sync verified
      // provider data on the ZITADEL-owned profile, never on a Clerk row.
      await tx.update(UserTable).set({ name: safeName, email: safeEmail })
        .where(eq(UserTable.id, userId))
    } else {
      await tx.insert(UserTable).values({ id: userId, name: safeName, email: safeEmail, imageUrl: "" })
    }
    await tx
      .insert(UserNotificationSettingsTable)
      .values({ userId })
      .onConflictDoNothing()

    return userId
  })
}

/** Create a one-hour opaque session, persisting only its SHA-256 digest. */
export async function createSession(userId: string): Promise<string> {
  const safeUserId = requireText(userId, "user id")
  if (!safeUserId.startsWith("zitadel_")) throw invalidSession()
  const [user] = await db
    .select({ id: UserTable.id })
    .from(UserTable)
    .where(eq(UserTable.id, safeUserId))
    .limit(1)
  if (!user) throw new Error("Unknown user")

  const token = randomBytes(32).toString("base64url")
  await db.insert(IdentitySessionTable).values({
    tokenHash: hashToken(token),
    userId: safeUserId,
    expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
  })
  return token
}

// Serialize with unlink so a stale callback cannot recreate a revoked session.
export async function loginWithProfile(
  profile: ProvisionInput & { mfa: boolean },
  activeClerkAccount: (id: string, email: string) => Promise<boolean>,
) {
  const subjectKey = userIdFor(profile.issuer, profile.subject)
  const [link] = await db.select().from(IdentityLinkTable).where(eq(IdentityLinkTable.subjectKey, subjectKey))
  if (!link) {
    if (!canProvision(profile.subject)) throw invalidSession()
    return createSession(await provision(profile))
  }
  if (!linkingEnabled() || !profile.mfa || !await activeClerkAccount(link.userId, profile.email)) {
    throw invalidSession()
  }
  return db.transaction(async tx => {
    const [user] = await tx.select().from(UserTable).where(eq(UserTable.id, link.userId)).for("update")
    const [current] = await tx.select().from(IdentityLinkTable).where(eq(IdentityLinkTable.subjectKey, subjectKey))
    if (!user || current?.userId !== user.id || user.email.toLowerCase() !== profile.email.toLowerCase()) {
      throw invalidSession()
    }
    const token = randomBytes(32).toString("base64url")
    await tx.insert(IdentitySessionTable).values({
      tokenHash: hashToken(token), userId: user.id, expiresAt: new Date(Date.now() + SESSION_LIFETIME_MS),
    })
    return token
  })
}

export async function readSession(token: string, principalOnly = false): Promise<IdentitySession | null> {
  if (typeof token !== "string" || token.length === 0) return null

  const [row] = await db
    .select({
      userId: UserTable.id,
      name: UserTable.name,
      membershipId: OrganizationMembershipTable.userId,
      orgId: OrganizationMembershipTable.organizationId,
      orgName: OrganizationTable.name,
      role: OrganizationMembershipTable.role,
    })
    .from(IdentitySessionTable)
    .innerJoin(UserTable, eq(UserTable.id, IdentitySessionTable.userId))
    .leftJoin(
      OrganizationMembershipTable,
      and(
        eq(OrganizationMembershipTable.userId, IdentitySessionTable.userId),
        eq(OrganizationMembershipTable.organizationId, IdentitySessionTable.organizationId),
      ),
    )
    .leftJoin(OrganizationTable, eq(OrganizationTable.id, IdentitySessionTable.organizationId))
    .where(and(
      eq(IdentitySessionTable.tokenHash, hashToken(token)),
      gt(IdentitySessionTable.expiresAt, sql`now()`),
    ))
    .limit(1)

  if (!row || (!row.userId.startsWith("zitadel_") && !linkingEnabled())) return null
  const migrated = row.orgId?.startsWith("org_")
  const access = !principalOnly && migrated && row.orgId && row.role
    ? await migratedAccess(row.userId, row.orgId, row.role) : null
  if (principalOnly || (migrated && !access) || !row.membershipId || !row.orgId || !row.orgName || !row.role) {
    return {
      userId: row.userId,
      name: row.name,
      orgId: null,
      orgName: null,
      role: null,
    }
  }

  return {
    userId: row.userId,
    name: row.name,
    orgId: row.orgId,
    orgName: row.orgName,
    ...access,
    role: row.role,
  }
}

export async function destroySession(token: string): Promise<void> {
  if (typeof token !== "string" || token.length === 0) return
  await db
    .delete(IdentitySessionTable)
    .where(eq(IdentitySessionTable.tokenHash, hashToken(token)))
}

export async function organizations(userId: string): Promise<IdentityOrganization[]> {
  const safeUserId = requireText(userId, "user id")
  const rows = await db
    .select({
      id: OrganizationTable.id,
      name: OrganizationTable.name,
      role: OrganizationMembershipTable.role,
    })
    .from(OrganizationMembershipTable)
    .innerJoin(OrganizationTable, eq(OrganizationTable.id, OrganizationMembershipTable.organizationId))
    .where(eq(OrganizationMembershipTable.userId, safeUserId))
    .orderBy(asc(OrganizationMembershipTable.createdAt), asc(OrganizationTable.id))

  const visible = await Promise.all(rows.map(async row =>
    !row.id.startsWith("org_") || !!await migratedAccess(userId, row.id, row.role)))
  return rows.filter((_, i) => visible[i])
}

export async function createOrganization(token: string, name: string): Promise<void> {
  const safeName = requireText(name, "organization name")
  if (typeof token !== "string" || token.length === 0) throw invalidSession()
  const tokenHash = hashToken(token)

  await db.transaction(async tx => {
    const [session] = await tx
      .select({ userId: IdentitySessionTable.userId, expiresAt: IdentitySessionTable.expiresAt })
      .from(IdentitySessionTable)
      .where(eq(IdentitySessionTable.tokenHash, tokenHash))
      .for("update")
    if (!session || session.expiresAt.getTime() <= Date.now()) throw invalidSession()

    const organizationId = `zitadel_${randomUUID()}`
    await tx.insert(OrganizationTable).values({
      id: organizationId,
      name: safeName,
      // verifiedAt deliberately remains null. Verification is a separate,
      // human-controlled workflow.
    })
    await tx.insert(OrganizationMembershipTable).values({
      userId: session.userId,
      organizationId,
      role: "owner",
    })
    await tx
      .update(IdentitySessionTable)
      .set({ organizationId })
      .where(eq(IdentitySessionTable.tokenHash, tokenHash))
  })
}

export async function switchOrganization(token: string, orgId: string | null): Promise<void> {
  if (typeof token !== "string" || token.length === 0) throw invalidSession()
  if (orgId !== null && (typeof orgId !== "string" || orgId.trim().length === 0)) {
    throw new Error("Invalid organization")
  }
  const tokenHash = hashToken(token)

  await db.transaction(async tx => {
    const [session] = await tx
      .select({ userId: IdentitySessionTable.userId, expiresAt: IdentitySessionTable.expiresAt })
      .from(IdentitySessionTable)
      .where(eq(IdentitySessionTable.tokenHash, tokenHash))
      .for("update")
    if (!session || session.expiresAt.getTime() <= Date.now()) throw invalidSession()

    if (orgId !== null) {
      const [membership] = await tx
        .select({ role: OrganizationMembershipTable.role })
        .from(OrganizationMembershipTable)
        .where(and(
          eq(OrganizationMembershipTable.userId, session.userId),
          eq(OrganizationMembershipTable.organizationId, orgId),
        ))
        .limit(1)
      if (!membership || (orgId.startsWith("org_") &&
          !await migratedAccess(session.userId, orgId, membership.role))) {
        throw new Error("Not authorized for this organization")
      }
    }

    await tx
      .update(IdentitySessionTable)
      .set({ organizationId: orgId })
      .where(eq(IdentitySessionTable.tokenHash, tokenHash))
  })
}
