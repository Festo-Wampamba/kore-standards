import { createHash, randomBytes } from "node:crypto"
import { and, asc, eq, gt, sql } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  EmployerAccessTable,
  IdentitySessionTable,
  OrganizationInvitationTable,
  OrganizationMembershipTable,
  OrganizationTable,
  UserTable,
} from "@/drizzle/schema"
import { staging } from "./policy"

export const invitationRoles = ["owner", "reviewer"] as const
export type InvitationRole = (typeof invitationRoles)[number]

// The invitation token itself is 256 bits and is never persisted; only its digest is stored.
export const INVITATION_LIFETIME_MS = 24 * 60 * 60 * 1000

export type OrganizationMember = {
  userId: string
  name: string
  email: string
  role: InvitationRole
  createdAt: Date
}

export type PendingInvitation = {
  tokenHash: string
  email: string
  role: InvitationRole
  expiresAt: Date
  createdAt: Date
}

export type CreatedInvitation = {
  token: string
  tokenHash: string
  organizationId: string
  email: string
  role: InvitationRole
  expiresAt: Date
}

export type AcceptedInvitation = {
  organizationId: string
  organizationName: string
  role: InvitationRole
  alreadyMember: boolean
}

type InvitationSession = {
  tokenHash: string
  userId: string
  organizationId: string | null
}

// Keep this type local to the service so transaction helpers retain Drizzle's
// checked query types without exposing a second database abstraction.
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex")
}

function requireToken(value: unknown): string {
  if (typeof value !== "string" || value.length < 32 || value.length > 512) {
    throw new Error("Invalid invitation token")
  }
  return value
}

function requireId(value: unknown, field: string): string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 200) {
    throw new Error(`Invalid ${field}`)
  }
  return value.trim()
}

function normalizeEmail(value: unknown): string {
  if (typeof value !== "string") throw new Error("Invalid email")
  const email = value.trim().toLowerCase()
  // This is intentionally conservative.  The identity provider already
  // verifies the address at sign-in; invitation input only needs a bounded,
  // ordinary mailbox address and must never become an HTML or SQL fragment.
  if (email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Invalid email")
  }
  return email
}

function requireRole(value: unknown): InvitationRole {
  if (value === "owner" || value === "reviewer") return value
  throw new Error("Invalid organization role")
}

function invalidSession(): Error {
  return new Error("Invalid or expired trial session")
}

function unauthorized(): Error {
  return new Error("Not authorized for this organization")
}

function invalidInvitation(): Error {
  return new Error("Invitation is invalid or expired")
}

async function session(tx: Transaction, rawToken: unknown, requireOrganization = false): Promise<InvitationSession> {
  if (typeof rawToken !== "string" || rawToken.length === 0) throw invalidSession()
  const tokenHash = hashToken(rawToken)
  const [row] = await tx
    .select({
      userId: IdentitySessionTable.userId,
      organizationId: IdentitySessionTable.organizationId,
      expiresAt: IdentitySessionTable.expiresAt,
    })
    .from(IdentitySessionTable)
    .where(eq(IdentitySessionTable.tokenHash, tokenHash))
    .for("update")

  if (!row || row.expiresAt.getTime() <= Date.now() || (requireOrganization && !row.organizationId)) {
    throw invalidSession()
  }

  return { tokenHash, userId: row.userId, organizationId: row.organizationId }
}

async function requireManagedTeam(tx: Transaction, orgId: string) {
  if (!orgId.startsWith("org_")) return
  const [managed] = await tx.select({ id: EmployerAccessTable.organizationId }).from(EmployerAccessTable)
    .where(eq(EmployerAccessTable.organizationId, orgId))
  if (!managed) throw unauthorized()
}

/** Recheck the active session and its membership; never trust a submitted org id. */
async function owner(tx: Transaction, rawToken: unknown) {
  const active = await session(tx, rawToken, true)
  if (!active.organizationId) throw invalidSession()
  await requireManagedTeam(tx, active.organizationId)
  const [membership] = await tx
    .select({ role: OrganizationMembershipTable.role })
    .from(OrganizationMembershipTable)
    .where(and(
      eq(OrganizationMembershipTable.userId, active.userId),
      eq(OrganizationMembershipTable.organizationId, active.organizationId),
    ))
    .for("update")
  if (!membership || membership.role !== "owner") throw unauthorized()
  return { ...active, organizationId: active.organizationId }
}

async function ownerRows(tx: Transaction, organizationId: string) {
  // Lock owners in a deterministic order before a demotion/removal so two
  // simultaneous requests cannot both turn the last owner into a reviewer.
  return tx
    .select({ userId: OrganizationMembershipTable.userId })
    .from(OrganizationMembershipTable)
    .where(and(
      eq(OrganizationMembershipTable.organizationId, organizationId),
      eq(OrganizationMembershipTable.role, "owner"),
    ))
    .orderBy(asc(OrganizationMembershipTable.userId))
    .for("update")
}

function tokenHashForRevocation(value: unknown): string {
  if (typeof value !== "string" || value.length === 0 || value.length > 512) {
    throw new Error("Invalid invitation")
  }
  // The management page sends the stored digest.  Accepting a raw token as
  // well keeps the service useful to non-HTML callers without ever persisting
  // or comparing a plaintext token.
  return /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : hashToken(requireToken(value))
}

function shareableLink(token: string): string {
  return new URL(`/auth/trial/invite/${hashToken(token)}#${token}`, staging).toString()
}

/** Create an opaque, one-use invitation for the active organization. */
export async function createInvitation(
  sessionToken: string,
  emailInput: string,
  roleInput: InvitationRole,
): Promise<CreatedInvitation & { link: string }> {
  const email = normalizeEmail(emailInput)
  const role = requireRole(roleInput)

  return db.transaction(async tx => {
    const active = await owner(tx, sessionToken)
    const token = randomBytes(32).toString("base64url")
    const tokenHash = hashToken(token)
    const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS)

    // Reissuing an invitation to the same address invalidates the old link.
    // This prevents an owner from accidentally leaving several live role
    // grants in circulation while keeping the table one-use by construction.
    await tx
      .delete(OrganizationInvitationTable)
      .where(and(
        eq(OrganizationInvitationTable.organizationId, active.organizationId),
        eq(OrganizationInvitationTable.email, email),
      ))
    await tx.insert(OrganizationInvitationTable).values({
      tokenHash,
      organizationId: active.organizationId,
      inviterId: active.userId,
      email,
      role,
      expiresAt,
    })

    return { token, tokenHash, organizationId: active.organizationId, email, role, expiresAt, link: shareableLink(token) }
  })
}

/** List active members for the owner's current organization. */
export async function listOrganizationMembers(sessionToken: string): Promise<OrganizationMember[]> {
  return db.transaction(async tx => {
    const active = await owner(tx, sessionToken)
    return tx
      .select({
        userId: UserTable.id,
        name: UserTable.name,
        email: UserTable.email,
        role: OrganizationMembershipTable.role,
        createdAt: OrganizationMembershipTable.createdAt,
      })
      .from(OrganizationMembershipTable)
      .innerJoin(UserTable, eq(UserTable.id, OrganizationMembershipTable.userId))
      .where(eq(OrganizationMembershipTable.organizationId, active.organizationId))
      .orderBy(asc(OrganizationMembershipTable.createdAt), asc(UserTable.id))
  })
}

/** List invitations without exposing a plaintext bearer token. */
export async function listPendingInvitations(sessionToken: string): Promise<PendingInvitation[]> {
  return db.transaction(async tx => {
    const active = await owner(tx, sessionToken)
    return tx
      .select({
        tokenHash: OrganizationInvitationTable.tokenHash,
        email: OrganizationInvitationTable.email,
        role: OrganizationInvitationTable.role,
        expiresAt: OrganizationInvitationTable.expiresAt,
        createdAt: OrganizationInvitationTable.createdAt,
      })
      .from(OrganizationInvitationTable)
      .where(and(
        eq(OrganizationInvitationTable.organizationId, active.organizationId),
        gt(OrganizationInvitationTable.expiresAt, sql`now()`),
      ))
      .orderBy(asc(OrganizationInvitationTable.createdAt), asc(OrganizationInvitationTable.email))
  })
}

/**
 * Return non-sensitive invitation metadata for the link landing page.  A
 * digest is required, and expired links are indistinguishable from
 * unknown links to callers.
 */
export async function invitationPreview(tokenHash: string) {
  if (!/^[a-f0-9]{64}$/.test(tokenHash)) return null
  const [row] = await db
    .select({
      organizationId: OrganizationInvitationTable.organizationId,
      organizationName: OrganizationTable.name,
      role: OrganizationInvitationTable.role,
      expiresAt: OrganizationInvitationTable.expiresAt,
    })
    .from(OrganizationInvitationTable)
    .innerJoin(OrganizationTable, eq(OrganizationTable.id, OrganizationInvitationTable.organizationId))
    .where(and(
      eq(OrganizationInvitationTable.tokenHash, tokenHash),
      gt(OrganizationInvitationTable.expiresAt, sql`now()`),
    ))
    .limit(1)
  return row ?? null
}

/** Accept an invitation only for the verified email on the current session. */
export async function acceptInvitation(sessionToken: string, rawInvitationToken: string): Promise<AcceptedInvitation> {
  const invitationToken = requireToken(rawInvitationToken)
  return db.transaction(async tx => {
    // Acceptance is intentionally allowed while the user is in the personal
    // view (organizationId may be null).  The invitation itself becomes the
    // tenant selected below.
    const active = await session(tx, sessionToken)
    const tokenHash = hashToken(invitationToken)
    const [invitation] = await tx
      .select({
        organizationId: OrganizationInvitationTable.organizationId,
        organizationName: OrganizationTable.name,
        inviterId: OrganizationInvitationTable.inviterId,
        email: OrganizationInvitationTable.email,
        role: OrganizationInvitationTable.role,
        expiresAt: OrganizationInvitationTable.expiresAt,
      })
      .from(OrganizationInvitationTable)
      .innerJoin(OrganizationTable, eq(OrganizationTable.id, OrganizationInvitationTable.organizationId))
      .where(eq(OrganizationInvitationTable.tokenHash, tokenHash))
      .for("update")

    if (!invitation || invitation.expiresAt.getTime() <= Date.now()) throw invalidInvitation()

    await requireManagedTeam(tx, invitation.organizationId)
    // The original inviter must still be an owner.  This closes stale links
    // after an owner is demoted or removed before the invite is used.
    const [inviter] = await tx
      .select({ role: OrganizationMembershipTable.role })
      .from(OrganizationMembershipTable)
      .where(and(
        eq(OrganizationMembershipTable.userId, invitation.inviterId),
        eq(OrganizationMembershipTable.organizationId, invitation.organizationId),
      ))
      .for("update")
    if (!inviter || inviter.role !== "owner") throw invalidInvitation()

    const [user] = await tx
      .select({ email: UserTable.email })
      .from(UserTable)
      .where(eq(UserTable.id, active.userId))
      .for("update")
    if (!user || normalizeEmail(user.email) !== invitation.email) {
      // Do not consume a link for the wrong account; the intended verified
      // user may still use it before it expires.
      throw new Error("This invitation is for a different verified email")
    }

    const [existing] = await tx
      .select({ role: OrganizationMembershipTable.role })
      .from(OrganizationMembershipTable)
      .where(and(
        eq(OrganizationMembershipTable.userId, active.userId),
        eq(OrganizationMembershipTable.organizationId, invitation.organizationId),
      ))
      .for("update")

    await tx.delete(OrganizationInvitationTable).where(eq(OrganizationInvitationTable.tokenHash, tokenHash))
    if (existing) {
      return {
        organizationId: invitation.organizationId,
        organizationName: invitation.organizationName,
        role: existing.role,
        alreadyMember: true,
      }
    }

    await tx.insert(OrganizationMembershipTable).values({
      userId: active.userId,
      organizationId: invitation.organizationId,
      role: invitation.role,
    })
    // Make the newly accepted organization immediately active in this trial
    // session; readSession will still recheck the membership on every read.
    await tx
      .update(IdentitySessionTable)
      .set({ organizationId: invitation.organizationId })
      .where(eq(IdentitySessionTable.tokenHash, active.tokenHash))
    return {
      organizationId: invitation.organizationId,
      organizationName: invitation.organizationName,
      role: invitation.role,
      alreadyMember: false,
    }
  })
}

/** Change a member's role. Only an existing owner in the same tenant may do so. */
async function cancelOwnerInvitations(tx: Transaction, organizationId: string, inviterId: string) {
  await tx.delete(OrganizationInvitationTable).where(and(
    eq(OrganizationInvitationTable.organizationId, organizationId),
    eq(OrganizationInvitationTable.inviterId, inviterId),
  ))
}

export async function updateMembershipRole(
  sessionToken: string,
  targetUserIdInput: string,
  roleInput: InvitationRole,
): Promise<InvitationRole> {
  const targetUserId = requireId(targetUserIdInput, "member")
  const role = requireRole(roleInput)
  return db.transaction(async tx => {
    const active = await owner(tx, sessionToken)
    const [target] = await tx
      .select({ role: OrganizationMembershipTable.role })
      .from(OrganizationMembershipTable)
      .where(and(
        eq(OrganizationMembershipTable.userId, targetUserId),
        eq(OrganizationMembershipTable.organizationId, active.organizationId),
      ))
      .for("update")
    if (!target) throw unauthorized()
    if (target.role === role) return role
    if (target.role === "owner" && role === "reviewer" && (await ownerRows(tx, active.organizationId)).length <= 1) {
      throw new Error("An organization must keep at least one owner")
    }
    if (target.role === "owner") await cancelOwnerInvitations(tx, active.organizationId, targetUserId)
    await tx
      .update(OrganizationMembershipTable)
      .set({ role, importedPermissions: null })
      .where(and(
        eq(OrganizationMembershipTable.userId, targetUserId),
        eq(OrganizationMembershipTable.organizationId, active.organizationId),
      ))
    return role
  })
}

/** Remove a member and immediately invalidate all sessions in that organization. */
export async function revokeMembership(sessionToken: string, targetUserIdInput: string): Promise<void> {
  const targetUserId = requireId(targetUserIdInput, "member")
  await db.transaction(async tx => {
    const active = await owner(tx, sessionToken)
    const [target] = await tx
      .select({ role: OrganizationMembershipTable.role })
      .from(OrganizationMembershipTable)
      .where(and(
        eq(OrganizationMembershipTable.userId, targetUserId),
        eq(OrganizationMembershipTable.organizationId, active.organizationId),
      ))
      .for("update")
    if (!target) throw unauthorized()
    if (target.role === "owner" && (await ownerRows(tx, active.organizationId)).length <= 1) {
      throw new Error("An organization must keep at least one owner")
    }
    await cancelOwnerInvitations(tx, active.organizationId, targetUserId)
    await tx
      .delete(OrganizationMembershipTable)
      .where(and(
        eq(OrganizationMembershipTable.userId, targetUserId),
        eq(OrganizationMembershipTable.organizationId, active.organizationId),
      ))
    await tx
      .delete(IdentitySessionTable)
      .where(and(
        eq(IdentitySessionTable.userId, targetUserId),
        eq(IdentitySessionTable.organizationId, active.organizationId),
      ))
  })
}

/** Revoke a pending link without touching any other tenant's invitations. */
export async function revokeInvitation(sessionToken: string, tokenOrHash: string): Promise<void> {
  const tokenHash = tokenHashForRevocation(tokenOrHash)
  await db.transaction(async tx => {
    const active = await owner(tx, sessionToken)
    const result = await tx
      .delete(OrganizationInvitationTable)
      .where(and(
        eq(OrganizationInvitationTable.tokenHash, tokenHash),
        eq(OrganizationInvitationTable.organizationId, active.organizationId),
      ))
      .returning({ tokenHash: OrganizationInvitationTable.tokenHash })
    if (result.length === 0) throw unauthorized()
  })
}
