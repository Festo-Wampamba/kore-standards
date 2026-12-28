import { purgeExpiredRooms } from "@/features/recruitment/room"
import { clerkClient } from "@clerk/nextjs/server"
import { localGrant } from "@/services/identity/grant"
import { createResendSender } from "@/features/alerts/sender"
import { deliverInterviews } from "@/features/recruitment/notifications"
import { inngest } from "../client"

async function canManage(userId:string,organizationId:string) {
  const permission = "org:job_listing_applications:change_stage"
  const grant = await localGrant(organizationId,userId)
  if (grant) return !grant.denied && grant.permissions.includes(permission)
  if (organizationId.startsWith("zitadel_") || userId.startsWith("zitadel_")) return false
  const client = await clerkClient()
  const result = await client.organizations.getOrganizationMembershipList({organizationId,userId:[userId],limit:1})
  return result.data.some(row => row.permissions.includes(permission))
}

export const interviewAlerts = inngest.createFunction({
  id:"interview-notifications", triggers:[{cron:"*/5 * * * *"}], concurrency:1,
},async () => {
  await purgeExpiredRooms()
  const url = process.env.APP_URL
  if (process.env.ALERTS_ENABLED !== "true" || !url || !process.env.ALERT_FROM_EMAIL || !process.env.RESEND_API_KEY)
    return {disabled:true}
  const report = await deliverInterviews(new Date(),url,createResendSender(),canManage)
  if (report.failed) throw new Error("Interview delivery incomplete")
  return report
})
