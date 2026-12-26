import { clerkClient } from "@clerk/nextjs/server"
import { and, eq, gte, isNotNull, lt } from "drizzle-orm"
import { inngest } from "../client"
import { db } from "@/drizzle/db"
import {
  JobListingApplicationTable,
  JobListingTable,
  OrganizationTable,
  OrganizationUserSettingsTable,
  UserNotificationSettingsTable,
  UserTable,
} from "@/drizzle/schema"
import { runDailyAlerts } from "@/features/alerts/daily"
import { createResendSender } from "@/features/alerts/sender"
import { publicVacancy } from "@/features/recruitment/visibility"

const dailyAlertCron = "TZ=Africa/Kampala 0 7 * * *"

async function isCurrentOrganizationMember(userId: string, organizationId: string): Promise<boolean> {
  try {
    if (organizationId.startsWith("zitadel_") || userId.startsWith("zitadel_")) return false
    const client = await clerkClient()
    const memberships = await client.organizations.getOrganizationMembershipList({
      organizationId,
      userId: [userId],
      limit: 1,
    })
    return memberships.data.some(membership =>
      membership.permissions.includes("org:job_listing_applications:change_stage") ||
      membership.permissions.includes("org:job_listing_applications:change_rating"),
    )
  } catch {
    return false
  }
}

export const dailyAlerts = inngest.createFunction(
  {
    id: "alerts/daily",
    name: "Daily candidate and employer alerts",
    triggers: [{ cron: dailyAlertCron }],
  },
  async ({ step, event }) => {
    const enabled = process.env.ALERTS_ENABLED === "true"
    if (!enabled) {
      return { candidateEmails: 0, employerEmails: 0, skippedUnverifiedMemberships: 0 }
    }

    return step.run("send-daily-alerts", async () => {
      // Inngest supplies the scheduled event timestamp; using it keeps retries
      // on the same daily window instead of moving the boundary on each retry.
      const now = new Date(event.ts ?? Date.now())
      const since = new Date(now.getTime() - 24 * 60 * 60 * 1000)

      const [candidateRows, employerRows, jobs, applications] = await Promise.all([
        db.select({
          userId: UserNotificationSettingsTable.userId,
          email: UserTable.email,
          name: UserTable.name,
          optIn: UserNotificationSettingsTable.newJobEmailNotifications,
          aiPrompt: UserNotificationSettingsTable.aiPrompt,
        })
          .from(UserNotificationSettingsTable)
          .innerJoin(UserTable, eq(UserTable.id, UserNotificationSettingsTable.userId))
          .where(eq(UserNotificationSettingsTable.newJobEmailNotifications, true)),
        db.select({
          userId: OrganizationUserSettingsTable.userId,
          organizationId: OrganizationUserSettingsTable.organizationId,
          email: UserTable.email,
          name: UserTable.name,
          organizationName: OrganizationTable.name,
          optIn: OrganizationUserSettingsTable.newApplicationEmailNotification,
          minimumRating: OrganizationUserSettingsTable.minimumRating,
        })
          .from(OrganizationUserSettingsTable)
          .innerJoin(UserTable, eq(UserTable.id, OrganizationUserSettingsTable.userId))
          .innerJoin(OrganizationTable, eq(OrganizationTable.id, OrganizationUserSettingsTable.organizationId))
          .where(eq(OrganizationUserSettingsTable.newApplicationEmailNotification, true)),
        db.select({
          id: JobListingTable.id,
          title: JobListingTable.title,
          description: JobListingTable.description,
          city: JobListingTable.city,
          district: JobListingTable.district,
          postedAt: JobListingTable.postedAt,
        })
          .from(JobListingTable)
          .where(and(
            publicVacancy(),
            gte(JobListingTable.postedAt, since),
            lt(JobListingTable.postedAt, now),
          )),
        db.select({
          jobListingId: JobListingApplicationTable.jobListingId,
          jobTitle: JobListingTable.title,
          organizationId: JobListingTable.organizationId,
          organizationName: OrganizationTable.name,
          introducedAt: JobListingApplicationTable.introducedAt,
          rating: JobListingApplicationTable.rating,
          approvedAt: JobListingTable.approvedAt,
          organizationVerifiedAt: OrganizationTable.verifiedAt,
        })
          .from(JobListingApplicationTable)
          .innerJoin(JobListingTable, eq(JobListingTable.id, JobListingApplicationTable.jobListingId))
          .innerJoin(OrganizationTable, eq(OrganizationTable.id, JobListingTable.organizationId))
          .where(and(
            publicVacancy(),
            isNotNull(JobListingApplicationTable.introducedAt),
            gte(JobListingApplicationTable.introducedAt, since),
            lt(JobListingApplicationTable.introducedAt, now),
          )),
      ])

      return runDailyAlerts({
        now,
        jobs,
        candidates: candidateRows.filter(row => !row.userId.startsWith("zitadel_")),
        employers: employerRows,
        applications,
        appUrl: process.env.APP_URL,
        enabled,
        sender: createResendSender({ enabled }),
        membershipChecker: isCurrentOrganizationMember,
      })
    })
  },
)
