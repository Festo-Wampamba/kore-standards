import { assessmentProgress } from "@/features/vetting/progress"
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
    jobId: interviews.jobListingId, status: interviews.status, interviewTime: interviews.scheduledAt, decision: interviews.decision,
  }).from(interviews).where(eq(interviews.userId, userId))
    .orderBy(interviews.jobListingId, desc(interviews.version)).as("latest")
  const updates = db.selectDistinctOn([events.jobListingId], {
    jobId: events.jobListingId, kind: events.kind, appointment: events.scheduledAt,
  }).from(events).where(eq(events.userId,userId))
    .orderBy(events.jobListingId,desc(events.version)).as("updates")
  const rows = await db.select({
    update: updates.kind, appointment: updates.appointment,
    interview: latest.status, interviewTime: latest.interviewTime, decision: latest.decision, introduced: applications.introducedAt,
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
  const now = new Date()
  const counts = assessmentProgress(rows, now)
  const upcoming = rows.filter(r => r.introduced && r.appointment && r.appointment > now &&
    (r.update === "schedule" || r.appointment.getTime()-now.getTime() <= 86400000))
    .sort((a,b) => a.appointment!.getTime()-b.appointment!.getTime())
  const time = new Intl.DateTimeFormat("en-UG", { dateStyle:"medium", timeStyle:"short", timeZone:"Africa/Kampala" })
  return <>
    {upcoming.length > 0 && <section aria-label="Interview notifications" className="space-y-2 rounded-xl border border-teal-600/50 bg-teal-600/5 p-4">
      <h2 className="font-semibold">Interview notifications</h2>
      {upcoming.map(row => <Link key={row.id} className="block text-sm underline underline-offset-4" href={`/applications/${row.id}`}>
        {row.update === "schedule" ? "Reply to invitation" : row.update === "candidate_change_requested" ? "Time change pending" : "Coming up within 24 hours"} · {row.title} · {time.format(row.appointment!)} EAT
      </Link>)}
    </section>}
    <section className="space-y-3" aria-label="My assessment progress">
      <h2 className="font-semibold">My assessment progress</h2>
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["To start or finish", counts.action], ["Awaiting review", counts.waiting],
          ["Upcoming interviews", counts.scheduled], ["Introduced", counts.introduced]] as const).map(([name, count]) =>
          <div className="rounded-xl border bg-muted/20 p-3" key={name}>
            <dt className="text-xs text-muted-foreground">{name}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd>
          </div>)}
      </dl>
    </section>
    <ul className="divide-y rounded-xl border">
    {rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
      <div className="min-w-0 space-y-1 break-words">
        <h2 className="font-semibold">{row.status === "published" && row.approved && row.verified
          ? <Link href={`/job-listings/${row.id}`} className="underline underline-offset-4">{row.title}</Link>
          : row.title}</h2>
        <p>{row.employer}</p>
        <p className="text-muted-foreground text-sm">Applied {format.format(row.date)}</p>
        {row.interview === "scheduled" && row.interviewTime && row.verified && row.approved &&
          <p className="text-sm font-medium">KORE interview · {time.format(row.interviewTime)} EAT</p>}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Badge variant="secondary">{labels[row.stage]}</Badge>
        {row.introduced ? <Link className="text-sm font-medium underline underline-offset-4" href={`/applications/${row.id}`}>
          {row.appointment ? (row.update === "candidate_confirmed" ? "Confirmed · " :
            row.update === "candidate_change_requested" ? "Change requested · " : "Employer interview · ") + row.appointment.toLocaleString("en-UG", {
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
  </>
}
