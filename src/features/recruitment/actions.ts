"use server"

import { revalidatePath, updateTag } from "next/cache"
import { z } from "zod"
import { db } from "@/drizzle/db"
import { JobListingTable } from "@/drizzle/schema"
import { eq } from "drizzle-orm"
import { revalidateJobListingCache } from "@/features/jobListings/db/cache/jobListings"
import { getJobListingApplicationIdTag, getJobListingApplicationJobListingTag } from "@/features/jobListingApplications/db/cache/jobListingApplications"
import { planSchema } from "./plan-input"
import { updatePlan } from "./plans"
import { actor, independent, reviewerIds } from "./access"
import { candidateBookingResponse, changeCandidate, changeSchema, requestReview, verifyVacancy } from "./workflow"

export async function recruitmentAction(id: string, data: FormData) {
  const a = await actor()
  if (!a || !z.uuid().safeParse(id).success) return "Sign in and try again."
  const plan = planSchema.safeParse(Object.fromEntries(data))
  if (plan.success) {
    if (plan.data.action === "summary_consent") {
      if (!await updatePlan(a,id,plan.data)) return "This application is unavailable."
      revalidatePath("/applications/" + id)
      revalidatePath("/employer/comparison")
      return null
    }
    if (!await updatePlan(a,id,plan.data)) return plan.data.action === "availability"
      ? "Choose future Kampala times at least 30 minutes apart for an active introduction."
      : "Check your permissions and pool names. Up to 12 pools are allowed per profile."
    revalidatePath("/applications/" + id)
    revalidatePath("/employer/talent")
    return null
  }
  const parsed = changeSchema.safeParse(Object.fromEntries(data))
  if (!parsed.success) return "Check the required fields and try again."
  const change = parsed.data
  const job = await db.query.JobListingTable.findFirst({
    columns: { organizationId: true }, where: eq(JobListingTable.id, id),
  })
  const unavailable = "This action is unavailable. Refresh and check your access."
  if (!job) return unavailable
  const org = job.organizationId
  let ok = false
  if (change.action === "request") {
    ok = await requestReview(a, id, change.note)
  } else if (change.action === "approve" || change.action === "return") {
    if (!a.verifier || !(await independent(org, a.userId))) return unavailable
    if (change.action === "approve" && (!reviewerIds().includes(change.reviewer) ||
        !(await independent(org, change.reviewer)))) return "Choose an independent KORE reviewer."
    ok = await verifyVacancy(a, id, org, change)
  } else {
    ok = change.action === "confirm" || change.action === "request_change"
      ? await candidateBookingResponse(a, id, change)
      : await changeCandidate(a, id, change)
    if (!ok && change.action === "schedule") {
      return "Could not book this time. Refresh the application and choose a free 30-minute period in Kampala time."
    }
    if (ok) {
      updateTag(getJobListingApplicationIdTag({ jobListingId: id, userId: change.candidateId }))
      updateTag(getJobListingApplicationJobListingTag(id))
      revalidatePath("/applications")
      revalidatePath("/applications/" + id)
      revalidatePath("/employer/talent")
      revalidatePath("/employer/comparison")
    }
  }
  if (!ok) return unavailable
  revalidateJobListingCache({ id, organizationId: org })
  revalidatePath("/review")
  revalidatePath("/employer/job-listings/" + id)
  return null
}
