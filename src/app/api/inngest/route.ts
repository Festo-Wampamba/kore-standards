import { interviewAlerts } from "@/services/inngest/functions/interviews"
import { createResumeSummary } from "@/services/inngest/functions/resume"
import { dailyAlerts } from "@/services/inngest/functions/alerts"
import { applicationCreated, inngest } from "@/services/inngest/client"
import {
  clerkCreateOrganization, clerkUpdateOrganization, clerkDeleteOrganization,
  clerkCreateUser, clerkUpdateUser, clerkDeleteUser,
} from "@/services/inngest/functions/clerk"
import { revalidateJobListingApplicationCache } from "@/features/jobListingApplications/db/cache/jobListingApplications"
import { serve } from "inngest/next"

const refreshApplications = inngest.createFunction(
  { id: "refresh-job-applications", triggers: [applicationCreated] },
  async ({ event }) => {
    revalidateJobListingApplicationCache(event.data)
    return { refreshed: true }
  },
)

export const { GET, POST, PUT } = serve({
  client: inngest,
  functions: [
    clerkCreateUser, clerkUpdateUser, clerkDeleteUser,
    clerkCreateOrganization, clerkUpdateOrganization, clerkDeleteOrganization,
    refreshApplications,
    dailyAlerts,
    interviewAlerts,
    createResumeSummary,
  ],
})
