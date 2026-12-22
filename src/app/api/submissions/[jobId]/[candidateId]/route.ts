import { z } from "zod"
import { eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { JobListingTable } from "@/drizzle/schema"
import { actor, independent } from "@/features/recruitment/access"
import { submittedFile } from "@/features/recruitment/workflow"

export async function GET(request: Request, context: RouteContext<"/api/submissions/[jobId]/[candidateId]">) {
  const { jobId, candidateId } = await context.params
  const a = await actor()
  const denied = () => new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } })
  if (!a || !z.uuid().safeParse(jobId).success) return denied()
  const review = new URL(request.url).searchParams.get("scope") === "review"
  if (review) {
    if (!a.reviewer) return denied()
    const job = await db.query.JobListingTable.findFirst({
      columns: { organizationId: true, reviewerId: true }, where: eq(JobListingTable.id, jobId),
    })
    if (job?.reviewerId !== a.userId || !(await independent(job.organizationId, a.userId))) return denied()
  }
  const file = await submittedFile(a, jobId, candidateId, review ? "review" : "employer")
  if (!file) return denied()
  return new Response(new Uint8Array(file), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="application.pdf"',
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } })
}
