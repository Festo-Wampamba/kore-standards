import assert from "node:assert/strict"
import { createHash, randomUUID } from "node:crypto"
import test from "node:test"
import { and, eq, inArray } from "drizzle-orm"

test("organization invitations are one-use, tenant-scoped, and revoke active access", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const {
    IdentitySessionTable,
    OrganizationInvitationTable,
    OrganizationMembershipTable,
    OrganizationTable,
    UserTable,
  } = await import("../src/drizzle/schema")
  const {
    acceptInvitation, invitationPreview,
    createInvitation,
    listOrganizationMembers,
    listPendingInvitations,
    revokeInvitation,
    revokeMembership,
    updateMembershipRole,
  } = await import("../src/services/identity/invitations")
  const { createSession, readSession, switchOrganization } = await import("../src/services/identity/store")

  const suffix = randomUUID()
  const orgA = `invite-org-a-${suffix}`
  const orgB = `invite-org-b-${suffix}`
  const users = [
    { id: `zitadel_invite-owner-a-${suffix}`, name: "Owner A", email: `owner-a-${suffix}@example.invalid` },
    { id: `zitadel_invite-owner-b-${suffix}`, name: "Owner B", email: `owner-b-${suffix}@example.invalid` },
    { id: `zitadel_invite-other-owner-${suffix}`, name: "Other Owner", email: `other-owner-${suffix}@example.invalid` },
    { id: `zitadel_invite-reviewer-${suffix}`, name: "Reviewer", email: `reviewer-${suffix}@example.invalid` },
    { id: `zitadel_invite-wrong-${suffix}`, name: "Wrong Address", email: `wrong-${suffix}@example.invalid` },
  ]
  const sessions: string[] = []

  t.after(async () => {
    await db.delete(OrganizationTable).where(inArray(OrganizationTable.id, [orgA, orgB]))
    await db.delete(UserTable).where(inArray(UserTable.id, users.map(user => user.id)))
    await db.$client.end()
  })

  await db.insert(UserTable).values(users.map(user => ({ ...user, imageUrl: "" })))
  await db.insert(OrganizationTable).values([
    { id: orgA, name: "Invitation Org A" },
    { id: orgB, name: "Invitation Org B" },
  ])
  await db.insert(OrganizationMembershipTable).values([
    { userId: users[0].id, organizationId: orgA, role: "owner" },
    { userId: users[1].id, organizationId: orgA, role: "owner" },
    { userId: users[2].id, organizationId: orgB, role: "owner" },
  ])

  const [ownerAToken, ownerBToken, otherOwnerToken, reviewerToken, wrongToken] = await Promise.all(
    users.map(async user => {
      const token = await createSession(user.id)
      sessions.push(token)
      return token
    }),
  )
  await switchOrganization(ownerAToken, orgA)
  await switchOrganization(ownerBToken, orgA)
  await switchOrganization(otherOwnerToken, orgB)

  const created = await createInvitation(ownerAToken, users[3].email, "reviewer")
  assert.match(created.token, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(created.tokenHash, createHash("sha256").update(created.token).digest("hex"))
  assert.equal(new URL(created.link).hash, "#" + created.token)
  assert.equal(new URL(created.link).pathname.includes(created.token), false)
  assert.equal((await invitationPreview(created.tokenHash))?.organizationName, "Invitation Org A")
  assert.ok(created.expiresAt.getTime() > Date.now())
  assert.ok(created.expiresAt.getTime() <= Date.now() + 24 * 60 * 60 * 1000 + 1_000)

  const [stored] = await db
    .select()
    .from(OrganizationInvitationTable)
    .where(eq(OrganizationInvitationTable.tokenHash, created.tokenHash))
  assert.equal(stored.email, users[3].email)
  assert.equal(stored.organizationId, orgA)
  assert.equal(stored.role, "reviewer")
  assert.equal(stored.tokenHash.includes(created.token), false)

  const accepted = await acceptInvitation(reviewerToken, created.token)
  assert.deepEqual(accepted, {
    organizationId: orgA,
    organizationName: "Invitation Org A",
    role: "reviewer",
    alreadyMember: false,
  })
  assert.equal((await readSession(reviewerToken))?.role, "reviewer")
  assert.equal((await readSession(reviewerToken))?.orgId, orgA)
  await assert.rejects(acceptInvitation(reviewerToken, created.token), /invalid or expired/i)
  assert.equal((await listOrganizationMembers(ownerAToken)).some(member => member.userId === users[3].id), true)

  // The invitation email is checked against the verified account represented
  // by the current session, and a mismatch leaves the link available.
  const wrongEmail = await createInvitation(ownerAToken, users[4].email, "reviewer")
  await assert.rejects(acceptInvitation(reviewerToken, wrongEmail.token), /different verified email/i)
  assert.equal((await listPendingInvitations(ownerAToken)).some(invite => invite.tokenHash === wrongEmail.tokenHash), true)

  // A link created by an owner becomes invalid if that inviter is demoted or
  // removed before acceptance.
  const stale = await createInvitation(ownerAToken, users[4].email, "owner")
  await updateMembershipRole(ownerBToken, users[0].id, "reviewer")
  await assert.rejects(acceptInvitation(wrongToken, stale.token), /invalid or expired/i)

  // Reviewers cannot invite, promote or remove members, and an owner in a
  // different organization cannot address this organization's membership.
  await assert.rejects(createInvitation(reviewerToken, users[4].email, "owner"), /not authorized/i)
  await assert.rejects(updateMembershipRole(reviewerToken, users[1].id, "owner"), /not authorized/i)
  await assert.rejects(updateMembershipRole(otherOwnerToken, users[1].id, "reviewer"), /not authorized/i)
  await assert.rejects(revokeMembership(otherOwnerToken, users[3].id), /not authorized/i)

  // The sole remaining owner cannot be demoted or removed.
  await assert.rejects(updateMembershipRole(ownerBToken, users[1].id, "reviewer"), /at least one owner/i)
  await assert.rejects(revokeMembership(ownerBToken, users[1].id), /at least one owner/i)

  // A pending link can be revoked by an owner, but only in that owner’s org.
  await assert.rejects(revokeInvitation(ownerBToken, stale.tokenHash), /not authorized/i)
  const pending = await createInvitation(ownerBToken, users[4].email, "reviewer")
  await assert.rejects(revokeInvitation(otherOwnerToken, pending.tokenHash), /not authorized/i)
  await revokeInvitation(ownerBToken, pending.tokenHash)
  await assert.rejects(acceptInvitation(wrongToken, pending.token), /invalid or expired/i)
  await assert.rejects(acceptInvitation(wrongToken, wrongEmail.token), /invalid or expired/i)
  await assert.rejects(acceptInvitation(wrongToken, stale.token), /invalid or expired/i)

  // Removing a reviewer deletes all sessions scoped to this organization.
  await revokeMembership(ownerBToken, users[3].id)
  assert.equal(await readSession(reviewerToken), null)
  const remaining = await db
    .select({ userId: OrganizationMembershipTable.userId })
    .from(OrganizationMembershipTable)
    .where(and(
      eq(OrganizationMembershipTable.organizationId, orgA),
      eq(OrganizationMembershipTable.userId, users[3].id),
    ))
  assert.deepEqual(remaining, [])

  // Ensure cleanup covered the sessions created for this test even if a
  // future schema changes organization cascades.
  assert.ok(sessions.length === users.length)
  assert.equal(await db.select({ tokenHash: IdentitySessionTable.tokenHash }).from(IdentitySessionTable)
    .where(inArray(IdentitySessionTable.tokenHash, sessions.map(token => createHash("sha256").update(token).digest("hex")))).then(rows => rows.length), 4)
})
