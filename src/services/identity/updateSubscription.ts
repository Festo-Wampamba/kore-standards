import { and, eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { EmployerSubscriptionTable as subscriptions, OrganizationMembershipTable as members } from "@/drizzle/schema"
import { catalog, change } from "./subscription.mjs"
import { staging } from "./policy"

export async function updateSubscription(userId: string, orgId: string, input: unknown) {
  const { organizationId, revision, plan, expiresAt } = change.parse(input)
  const admins = (process.env.KORE_SUBSCRIPTION_ADMIN_IDS ?? "").split(",").map(id => id.trim())
  if (process.env.APP_URL !== staging || organizationId !== orgId || !admins.includes(userId) ||
      (expiresAt && (plan === "suspend" || Date.parse(expiresAt) <= Date.now()))) throw new Error("Invalid change")
  await db.transaction(async tx => {
    const [owner] = await tx.select().from(members).where(and(eq(members.organizationId, orgId),
      eq(members.userId, userId), eq(members.role, "owner"))).for("update")
    if (!owner) throw new Error("Not authorized")
    const [updated] = await tx.update(subscriptions).set({
      revision: revision + 1, updatedAt: new Date(), enabled: plan !== "suspend",
      ...(plan === "suspend" ? {} : { slug: plan, features: catalog[plan], expiresAt: expiresAt ? new Date(expiresAt) : null }),
    }).where(and(eq(subscriptions.organizationId, orgId), eq(subscriptions.revision, revision))).returning()
    if (!updated) throw new Error("Stale revision")
  })
}
