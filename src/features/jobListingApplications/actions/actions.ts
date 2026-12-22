"use server"

import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import { updateTag } from "next/cache"
import z from "zod"
import { newJobListingApplicationSchema } from "./schemas"
import { insertJobListingApplication } from "../db/JobListingApplications"
import { getJobListingApplicationIdTag, getJobListingApplicationJobListingTag } from "../db/cache/jobListingApplications"
import { applicationCreated, inngest } from "@/services/inngest/client"

export async function createJobListingApplication(
  jobListingId: string,
  unsafeData: z.infer<typeof newJobListingApplicationSchema>,
) {
  const { userId } = await getCurrentUser()
  const parsed = newJobListingApplicationSchema.safeParse(unsafeData)
  if (!userId || !z.uuid().safeParse(jobListingId).success || !parsed.success) {
    return { error: true, message: "Unable to submit this application." }
  }

  const ids = { jobListingId, userId }
  const result = await insertJobListingApplication({ ...ids, ...parsed.data })
  if (result === "unavailable") {
    return { error: true, message: "A résumé and a published listing are required." }
  }
  updateTag(getJobListingApplicationIdTag(ids))
  updateTag(getJobListingApplicationJobListingTag(jobListingId))
  if (result === "duplicate") {
    return { error: false, message: "You've already applied for this job." }
  }

  try {
    await inngest.send(applicationCreated.create(ids))
  } catch {
    // The application is committed and local caches have already been refreshed.
    console.error("Application saved, but the background cache refresh could not be scheduled.")
  }
  return { error: false, message: "Your application was successfully submitted." }
}
