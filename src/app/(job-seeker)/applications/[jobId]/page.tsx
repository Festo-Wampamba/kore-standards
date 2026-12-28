import { CandidateUpdates } from "@/features/recruitment/CandidateUpdates"
import { Suspense } from "react"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { and, eq } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/drizzle/db"
import { JobListingTable as jobs, OrganizationTable as employers, JobListingApplicationTable as apps } from "@/drizzle/schema"
import { JobListingBadges } from "@/features/jobListings/components/JobListingBadges"
import { CandidateInterview } from "@/features/vetting/CandidateInterview"
import { candidateHistory } from "@/features/vetting/workflow"
import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import { LoadingSpinner } from "@/components/LoadingSpinner"

type Props = { params: Promise<{ jobId: string }> }

export default function InterviewPage(props: Props) {
  return <Suspense fallback={<LoadingSpinner />}><Interview {...props} /></Suspense>
}

async function Interview({ params }: Props) {
  const { userId } = await getCurrentUser()
  if (!userId) redirect("/sign-in")
  const { jobId } = await params
  if (!z.uuid().safeParse(jobId).success) notFound()
  const [row] = await db.select({ job: jobs, employer: employers.name, verified: employers.verifiedAt,
    stage: apps.stage, introduced: apps.introducedAt }).from(apps)
    .innerJoin(jobs, eq(jobs.id, apps.jobListingId)).innerJoin(employers, eq(employers.id, jobs.organizationId))
    .where(and(eq(apps.jobListingId, jobId), eq(apps.userId, userId)))
  if (!row) notFound()
  const [attempt, ...history] = await candidateHistory(jobId, userId)
  return <main className="mx-auto w-full max-w-3xl space-y-6 p-5 md:p-10">
    <Link className="text-sm underline underline-offset-4" href="/applications">Back to my applications</Link>
    <header className="space-y-2">
      <p className="text-muted-foreground text-sm">{row.employer} · Application</p>
      <h1 className="text-2xl font-semibold">{row.job.title}</h1>
      <div className="flex flex-wrap gap-2"><JobListingBadges jobListing={row.job} /></div>
    </header>
    {row.introduced && <CandidateUpdates active={row.stage === "interested"} userId={userId} jobId={jobId} employer={row.employer} />}
    {row.introduced && !attempt ? null : !row.verified || !row.job.approvedAt || (!attempt && (row.introduced || row.stage !== "applied"))
      ? <p>There is no open KORE interview for this application.</p>
      : <CandidateInterview jobId={jobId} attempt={attempt ?? null} history={history} />}
  </main>
}
