import { Suspense } from "react"
import Link from "next/link"
import { redirect } from "next/navigation"
import { desc, eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import {
  HiringEventTable as events, InterviewTable as interviews, JobListingApplicationTable as applications, JobListingTable as jobs,
  OrganizationTable as employers, type ApplicationStage,
} from "@/drizzle/schema"
import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import { Badge } from "@/components/ui/badge"
import { LoadingSpinner } from "@/components/LoadingSpinner"

const labels: Record<ApplicationStage, string> = {
  applied: "Submitted", interested: "Introduced to employer", interviewed: "Interviewed",
  hired: "Hired", denied: "Not selected",
}

export default function ApplicationsPage() {
  return <main className="mx-auto w-full max-w-3xl space-y-6 p-5 md:p-10">
    <h1 className="text-2xl font-semibold">My applications</h1>
    <Suspense fallback={<LoadingSpinner />}><ApplicationList /></Suspense>
  </main>
}

async function ApplicationList() {
  const { userId } = await getCurrentUser()
  if (!userId) redirect("/sign-in")
  const latest = db.selectDistinctOn([interviews.jobListingId], {
    jobId: interviews.jobListingId, status: interviews.status, decision: interviews.decision,
  }).from(interviews).where(eq(interviews.userId, userId))
    .orderBy(interviews.jobListingId, desc(interviews.version)).as("latest")
  const updates = db.selectDistinctOn([events.jobListingId], {
    jobId: events.jobListingId, kind: events.kind, appointment: events.scheduledAt,
  }).from(events).where(eq(events.userId,userId))
    .orderBy(events.jobListingId,desc(events.version)).as("updates")
  const rows = await db.select({
    update: updates.kind, appointment: updates.appointment,
    interview: latest.status, decision: latest.decision, introduced: applications.introducedAt,
    id: jobs.id, title: jobs.title, employer: employers.name, status: jobs.status,
    verified: employers.verifiedAt, approved: jobs.approvedAt, stage: applications.stage, date: applications.createdAt,
  }).from(applications)
    .innerJoin(jobs, eq(jobs.id, applications.jobListingId))
    .leftJoin(updates,eq(updates.jobId,jobs.id))
    .leftJoin(latest, eq(latest.jobId, jobs.id))
    .innerJoin(employers, eq(employers.id, jobs.organizationId))
    .where(eq(applications.userId, userId))
    .orderBy(desc(applications.createdAt))

  if (!rows.length) return <p>You haven’t applied yet. <Link className="underline" href="/">Browse jobs</Link></p>
  const format = new Intl.DateTimeFormat("en-UG", { dateStyle: "medium", timeZone: "Africa/Kampala" })
  return <ul className="divide-y rounded-xl border">
    {rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
      <div className="min-w-0 space-y-1 break-words">
        <h2 className="font-semibold">{row.status === "published" && row.approved && row.verified
          ? <Link href={`/job-listings/${row.id}`} className="underline underline-offset-4">{row.title}</Link>
          : row.title}</h2>
        <p>{row.employer}</p>
        <p className="text-muted-foreground text-sm">Applied {format.format(row.date)}</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="secondary">{labels[row.stage]}</Badge>
        {row.introduced ? <Link className="text-sm font-medium underline underline-offset-4" href={`/applications/${row.id}`}>
          {row.appointment ? "Employer interview · " + row.appointment.toLocaleString("en-UG", {
            dateStyle:"medium", timeStyle:"short", timeZone:"Africa/Kampala",
          }) + " EAT" : row.update === "cancel" ? "Interview cancelled" : row.update ? "Employer feedback" : "View introduction"}
        </Link> : row.approved && row.verified && (row.interview || row.stage === "applied") &&
          <Link href={`/applications/${row.id}`} className="text-sm font-medium underline underline-offset-4">
            {row.interview === "reviewed" ? (row.decision === "retry" ? "Feedback and retry" : "View feedback")
              : row.interview === "scheduled" ? "Interview details" : row.interview === "draft" ? "Resume interview"
              : row.interview ? "Interview status" : "Start interview"}
          </Link>}
      </div>
    </li>)}
  </ul>
}
