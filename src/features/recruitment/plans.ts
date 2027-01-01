import { and, eq, isNotNull, ne } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { InterviewPlanTable as plans, JobListingApplicationTable as apps,
  JobListingTable as jobs, OrganizationTable as orgs } from "@/drizzle/schema"
import type { Actor } from "./access"
import type { planSchema } from "./plan-input"
import type { z } from "zod"

export async function candidatePlan(jobListingId:string,userId:string) {
  const [row] = await db.select({slots:plans.slots, mail:plans.candidateMail, summaryConsentAt:plans.summaryConsentAt}).from(plans)
    .where(and(eq(plans.jobListingId,jobListingId),eq(plans.userId,userId)))
  return row
}

export async function updatePlan(a:Actor,jobListingId:string,input:z.infer<typeof planSchema>) {
  if (input.action === "summary_consent") {
    const key = and(eq(plans.jobListingId,jobListingId),eq(plans.userId,a.userId))
    // Withdrawal must remain possible even after a vacancy is closed.
    if (input.allow === "no") {
      await db.update(plans).set({summaryConsentAt:null}).where(key)
      return true
    }
    const [row] = await db.select({id:apps.jobListingId}).from(apps)
      .where(and(eq(apps.jobListingId,jobListingId),eq(apps.userId,a.userId),isNotNull(apps.introducedAt)))
    if (!row) return false
    const summaryConsentAt = new Date()
    await db.insert(plans).values({jobListingId,userId:a.userId,summaryConsentAt})
      .onConflictDoUpdate({target:[plans.jobListingId,plans.userId],set:{summaryConsentAt}})
    return true
  }
  const personal = input.action === "availability"
  if (!personal && (!a.orgId || !a.stage || a.userId === input.candidateId)) return false
  const userId = personal ? a.userId : input.candidateId
  return db.transaction(async tx => {
    const [application] = await tx.select({stage:apps.stage}).from(apps)
      .innerJoin(jobs,eq(jobs.id,apps.jobListingId)).innerJoin(orgs,eq(orgs.id,jobs.organizationId))
      .where(and(eq(apps.jobListingId,jobListingId),eq(apps.userId,userId),isNotNull(apps.introducedAt),
        personal ? undefined : and(eq(jobs.organizationId,a.orgId!), ne(apps.userId,a.userId)),
        isNotNull(jobs.approvedAt),isNotNull(orgs.verifiedAt))).for("update",{of:apps})
    if (!application) return false
    const [current] = await tx.select().from(plans).where(and(eq(plans.jobListingId,jobListingId),eq(plans.userId,userId)))
    let patch: Partial<typeof plans.$inferInsert>
    if (input.action === "availability") {
      const slots = [input.first,input.second,input.third].filter(Boolean).sort()
      const times = slots.map(s => Date.parse(s + ":00+03:00"))
      if (application.stage !== "interested" || times.some((t,i) => !Number.isFinite(t) || t <= Date.now() ||
        (i > 0 && t - times[i-1] < 1800000))) return false
      patch = {slots,candidateMail:input.mail === "yes"}
    } else if ("pool" in input) {
      const pools = current?.pools ?? []
      const rest = pools.filter(p => p.toLowerCase() !== input.pool.toLowerCase())
      if (input.action === "save_pool" && rest.length >= 12) return false
      patch = { pools:input.action === "save_pool" ? [...rest,input.pool] : rest }
    } else {
      if (current?.recruiterMailId && current.recruiterMailId !== a.userId) return false
      patch = {recruiterMailId:input.action === "subscribe" ? a.userId : null}
    }
    await tx.insert(plans).values({jobListingId,userId,...patch}).onConflictDoUpdate({
      target:[plans.jobListingId,plans.userId],set:patch,
    })
    return true
  })
}
