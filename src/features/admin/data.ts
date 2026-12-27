import { and, asc, count, desc, eq, isNotNull, isNull, sql } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/drizzle/db"
import {
  AdminEventTable as events, UserTable as users, OrganizationTable as orgs,
  EmployerSubscriptionTable as plans, IdentityLinkTable as links,
  OrganizationMembershipTable as members, JobListingApplicationTable as applications,
  IdentitySessionTable as sessions, OrganizationInvitationTable as invites,
  IdentityLinkRequestTable as requests, JobListingTable as jobs,
} from "@/drizzle/schema"
import { catalog } from "@/services/identity/subscription.mjs"
import { protectedAdmin, zitadelAdmin, type AdminPrincipal } from "./identity"
import { activeAdmin, appointed } from "./access"

export async function readDashboard(principal: AdminPrincipal) {
  if (typeof principal === "string" ? !await activeAdmin(principal)
    : await zitadelAdmin(principal.token) !== principal.userId) return null
  const [accounts, teams, history, [published], [applied]] = await Promise.all([
    db.select({ id: users.id, name: users.name, email: users.email,
      suspended: sql<boolean>`${users.suspendedAt} is not null`,
      linked: sql<boolean>`${links.userId} is not null` })
      .from(users).leftJoin(links, eq(links.userId, users.id)).orderBy(asc(users.name)),
    db.select({ id: orgs.id, name: orgs.name, verified: sql<boolean>`${orgs.verifiedAt} is not null`,
      members: db.$count(members, eq(members.organizationId, orgs.id)), plan: plans })
      .from(orgs).leftJoin(plans, eq(plans.organizationId, orgs.id)).orderBy(asc(orgs.name)),
    db.select().from(events).orderBy(desc(events.createdAt), desc(events.id)).limit(100),
    db.select({ total: count() }).from(jobs).where(eq(jobs.status, "published")),
    db.select({ total: count() }).from(applications),
  ])
  return {
    stats: { users: accounts.length, organizations: teams.length, verified: teams.filter(t => t.verified).length,
      linked: accounts.filter(u => u.linked).length, published: published.total, applications: applied.total },
    users: accounts, events: history,
    organizations: teams.map(({ plan, ...team }) => ({ ...team, subscription: plan && {
      slug: plan.slug, revision: plan.revision, expiresAt: plan.expiresAt,
      status: !plan.enabled ? "suspended" : plan.expiresAt && plan.expiresAt.getTime() <= Date.now() ? "expired" : "active",
    } })),
  }
}

const fields = { targetId: z.string().trim().min(1).max(255), reason: z.string().trim().min(5).max(200) }
const input = z.discriminatedUnion("action", [
  z.object({ ...fields, action: z.enum(["suspend-user", "restore-user", "verify-organization"]) }),
  z.object({ ...fields, action: z.literal("subscription"), revision: z.coerce.number().int().positive(),
    plan: z.enum(["free_org", "enterprise", "suspend"]),
    expiry: z.union([z.literal(""), z.iso.datetime({ local: true, precision: -1 }).refine(v => !v.endsWith("Z"))]).default("") }),
])

export async function changeAdmin(principal: AdminPrincipal, raw: unknown) {
  const actorId = typeof principal === "string" ? principal : principal.userId
  if (typeof principal === "string" && !appointed(actorId)) throw new Error("Not authorized")
  const data = input.parse(raw)
  const { action, targetId, reason } = data
  return db.transaction(async tx => {
    const [admin] = await tx.select({ id: users.id }).from(users)
      .where(and(eq(users.id, actorId), isNull(users.suspendedAt))).for("update")
    if (!admin || (typeof principal !== "string" && await zitadelAdmin(principal.token, tx) !== actorId)) throw new Error("Inactive administrator")
    let operation: string = action
    if (action === "suspend-user" || action === "restore-user") {
      if (appointed(targetId) || await protectedAdmin(targetId, tx)) throw new Error("Protected account")
      const block = action === "suspend-user"
      const [changed] = await tx.update(users).set({ suspendedAt: block ? new Date() : null })
        .where(and(eq(users.id, targetId), block ? isNull(users.suspendedAt) : isNotNull(users.suspendedAt)))
        .returning({ id: users.id })
      if (!changed) throw new Error("Stale user")
      if (block) {
        await tx.delete(sessions).where(eq(sessions.userId, targetId))
        await tx.delete(requests).where(eq(requests.userId, targetId))
        await tx.delete(invites).where(eq(invites.inviterId, targetId))
      }
    } else {
      const [org] = await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.id, targetId)).for("update")
      if (!org) throw new Error("Missing organization")
      const [member] = await tx.select({ id: members.userId }).from(members)
        .where(and(eq(members.organizationId, targetId), eq(members.userId, actorId)))
      if (member) throw new Error("Independent administrator required")
      if (data.action === "verify-organization") {
        const [changed] = await tx.update(orgs).set({ verifiedAt: new Date(), verifiedBy: actorId })
          .where(and(eq(orgs.id, targetId), isNull(orgs.verifiedAt))).returning({ id: orgs.id })
        if (!changed) throw new Error("Already verified")
      } else if (data.action === "subscription") {
        const expiresAt = data.expiry ? new Date(data.expiry + ":00+03:00") : null
        if (expiresAt && (data.plan === "suspend" || !(expiresAt.getTime() > Date.now()))) throw new Error("Invalid term")
        const [changed] = await tx.update(plans).set({
          enabled: data.plan !== "suspend", revision: data.revision + 1, updatedAt: new Date(),
          ...(data.plan === "suspend" ? {} : { slug: data.plan, features: catalog[data.plan], expiresAt }),
        }).where(and(eq(plans.organizationId, targetId), eq(plans.revision, data.revision))).returning()
        if (!changed) throw new Error("Stale subscription")
        operation = "subscription " + data.plan + " · revision " + changed.revision
      }
    }
    await tx.insert(events).values({ actorId, targetId, action: operation, reason })
    return { action, targetId }
  })
}
