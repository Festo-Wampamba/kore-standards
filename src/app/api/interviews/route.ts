import { evidenceGuide } from "@/features/vetting/evidence"
import { sameOrigin } from "@/features/operations/origin"
import { revalidatePath, revalidateTag } from "next/cache"
import { eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { JobListingTable as jobs } from "@/drizzle/schema"
import { actor, independent } from "@/features/recruitment/access"
import { candidateInput, prepareInput, reviewInput } from "@/features/vetting/validation"
import { candidateTransition, preparationSource, reviewerTransition } from "@/features/vetting/workflow"
import { getJobListingApplicationIdTag, getJobListingApplicationJobListingTag } from "@/features/jobListingApplications/db/cache/jobListingApplications"

function reply(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
}

export async function POST(request: Request) {
  const a = await actor()
  if (!a) return reply({ error: "Sign in to continue." }, 401)
  if (!sameOrigin(request)) return reply({ error: "Invalid origin." }, 403)
  if (Number(request.headers.get("content-length")) > 96000) return reply({ error: "Please shorten your answers." }, 413)
  const data = await request.json().catch(() => null)
  const candidate = candidateInput.safeParse(data)
  const review = prepareInput.or(reviewInput).safeParse(data)
  const conflict = () => reply({ error: "This step is unavailable or has changed. Check your saved answers and refresh before trying again." }, 409)
  try {
    if (candidate.success) {
      const attempt = await candidateTransition(a.userId, candidate.data)
      if (!attempt) return conflict()
      revalidatePath("/applications")
      revalidatePath("/applications/" + candidate.data.jobId)
      revalidatePath("/review")
      return reply({ ok: true, attempt })
    }
    if (!review.success) return reply({ error: "Check the required fields and length limits." }, 400)
    const input = review.data
    if (!a.reviewer) return reply({ error: "Access denied." }, 403)
    const job = await db.query.JobListingTable.findFirst({
      where: eq(jobs.id, input.jobId), columns: { organizationId: true, reviewerId: true },
    })
    if (job?.reviewerId !== a.userId || !(await independent(job.organizationId, a.userId))) {
      return reply({ error: "Access denied." }, 403)
    }
    if (input.action === "prepare") {
      const source = await preparationSource(a, input)
      return source ? reply(await evidenceGuide(source)) : conflict()
    }
    if (!await reviewerTransition(a, input)) return conflict()
    revalidateTag(getJobListingApplicationIdTag({jobListingId:input.jobId,userId:input.candidateId}), { expire: 0 })
    revalidateTag(getJobListingApplicationJobListingTag(input.jobId), { expire: 0 })
    revalidatePath("/review")
    revalidatePath("/applications")
    revalidatePath("/applications/" + input.jobId)
    revalidatePath("/employer/talent")
    revalidatePath("/employer/job-listings/" + input.jobId)
    return reply({ ok: true })
  } catch {
    // Database errors can include bound answers. Never log or echo them.
    return reply({ error: "Interview service unavailable. Keep this page open and try again." }, 503)
  }
}
