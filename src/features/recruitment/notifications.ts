import { createHash } from "node:crypto"
import { and, eq, gt, isNotNull, isNull, notExists, or, sql } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"
import { db } from "@/drizzle/db"
import { InterviewPlanTable as plans, HiringEventTable as events, UserTable as users,
  JobListingApplicationTable as apps, JobListingTable as jobs, OrganizationTable as orgs } from "@/drizzle/schema"
import type { AlertSender } from "../alerts/sender"

const later = alias(events,"later")
const recruiter = alias(users,"recruiter")
const eat = new Intl.DateTimeFormat("en-UG",{dateStyle:"medium",timeStyle:"short",timeZone:"Africa/Kampala"})

// Use the newest event as the durable queue. A superseded appointment must never
// produce a reminder. No applicant names, interview instructions or replies go to Resend.
export async function deliverInterviews(now:Date, appUrl:string, sender:AlertSender,
  canManage:(id:string,org:string)=>Promise<boolean>) {
  const rows = await db.select({plan:plans, event:events, email:users.email,
    recruiterEmail:recruiter.email, org:jobs.organizationId})
    .from(plans).innerJoin(events,and(eq(events.userId,plans.userId),eq(events.jobListingId,plans.jobListingId)))
    .innerJoin(apps,and(eq(apps.userId,plans.userId),eq(apps.jobListingId,plans.jobListingId)))
    .innerJoin(jobs,eq(jobs.id,plans.jobListingId)).innerJoin(orgs,eq(orgs.id,jobs.organizationId))
    .innerJoin(users,eq(users.id,plans.userId))
    .leftJoin(recruiter,and(eq(recruiter.id,plans.recruiterMailId),isNull(recruiter.suspendedAt)))
    .where(and(isNull(users.suspendedAt),isNotNull(apps.introducedAt),eq(apps.stage,"interested"),
      isNotNull(orgs.verifiedAt),isNotNull(jobs.approvedAt),
      or(eq(plans.candidateMail,true),isNotNull(plans.recruiterMailId)),
      notExists(db.select({version:later.version}).from(later).where(and(eq(later.userId,events.userId),
        eq(later.jobListingId,events.jobListingId),gt(later.version,events.version))))))
  let sent = 0
  let failed = 0
  for (const {plan,event,email,recruiterEmail,org} of rows) {
    const {userId,jobListingId,version,kind,scheduledAt} = event
    const remaining = scheduledAt ? scheduledAt.getTime() - now.getTime() : 0
    const fresh = now.getTime() - event.createdAt.getTime() < 86400000
    const key = and(eq(plans.jobListingId,jobListingId),eq(plans.userId,userId))
    const send = async (field:"candidateSent"|"recruiterSent"|"reminded", to:string, subject:string) => {
      const path = field === "recruiterSent" ? "/employer/talent" : "/applications/" + jobListingId
      const idempotencyKey = createHash("sha256").update(JSON.stringify([jobListingId,userId,version,field])).digest("hex")
      const text = [subject,scheduledAt ? eat.format(scheduledAt) + " EAT" : "",
        "Open KORE for current details and notification settings.",new URL(path,appUrl).href].filter(Boolean).join("\n")
      if (await sender.send({idempotencyKey,to,subject,text}) === false) return
      await db.update(plans).set({[field]:sql`greatest(${plans[field]}, ${version})`}).where(key)
      sent++
    }
    try {
      if (plan.candidateMail && plan.candidateSent < version && fresh &&
          (kind === "cancel" || (kind === "schedule" && remaining > 0))) {
        await send("candidateSent",email,kind === "cancel" ? "KORE interview cancelled" : "KORE interview booking updated")
      } else if (plan.candidateMail && plan.reminded < (kind === "candidate_confirmed" ? version-1 : version) && remaining > 0 && remaining <= 86400000 &&
        (kind === "candidate_confirmed" || (kind === "schedule" && now.getTime()-event.createdAt.getTime() >= 3600000))) {
        await send("reminded",email,"KORE interview reminder")
      }
      if (fresh && kind.startsWith("candidate_") && remaining > 0 && plan.recruiterSent < version &&
          plan.recruiterMailId && recruiterEmail && await canManage(plan.recruiterMailId,org)) {
        await send("recruiterSent",recruiterEmail,kind === "candidate_confirmed" ? "KORE interview confirmed" : "KORE interview time change requested")
      }
    } catch { failed++ }
  }
  return {sent,failed}
}
