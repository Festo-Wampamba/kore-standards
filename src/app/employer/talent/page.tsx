import { PoolControls, futureSlots } from "@/features/recruitment/Planning"
import { Suspense } from "react"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { BadgeCheck, CalendarDays, UsersRound } from "lucide-react"
import { actor } from "@/features/recruitment/access"
import { discoverTalent } from "@/features/recruitment/discovery"
import { EmployerInterview } from "@/features/recruitment/EmployerInterview"
import { Shortlist } from "@/features/recruitment/Shortlist"
import { formatWage } from "@/features/jobListings/lib/formatters"

export default function TalentPage() {
  return <Suspense fallback={<p className="p-6">Loading introductions…</p>}><Talent /></Suspense>
}

const date = new Intl.DateTimeFormat("en-UG", { dateStyle:"medium", timeZone:"Africa/Kampala" })
const time = new Intl.DateTimeFormat("en-UG", { dateStyle:"medium", timeStyle:"short", timeZone:"Africa/Kampala" })
const stages = { interested:"Introduced", interviewed:"Interviewed", hired:"Hired", denied:"Not selected", applied:"Applied" }

async function Talent() {
  const a = await actor()
  if (!a?.orgId) redirect("/organization/select")
  if (!a.stage && !a.rate) notFound()
  const profiles = await discoverTalent(a)
  const items = profiles.map(p => {
    const slots = p.stage === "interested" ? futureSlots(p.slots) : []
    const event = p.events[0]
    const needsChange = event?.kind === "candidate_change_requested"
    const appointment = event?.scheduledAt ?? null
    const recommended = p.stage === "interested" && p.verified && p.match.relevant
    const location = [...new Set([p.city, p.district].filter(Boolean))].join(", ")
    const title = [p.title, location].filter(Boolean).join(" · ")
    const id = p.jobId + ":" + p.userId
    return {
      id, name: p.name, stage: p.stage, skills: p.match.skills, rating: p.rating,
      scheduled: !!appointment,
      discovery: { directCount: recommended ? (p.match.directCount ?? 0) : 0, pools:p.pools ?? [], available:slots.length > 0, vacancy: p.jobId, title, district:p.district, verified:p.verified, recommended,
        introduced:p.introduced?.getTime() ?? 0, appointment:appointment?.getTime() ?? null, needsChange },
      content: <article className="min-w-0 space-y-4 rounded-xl border bg-card p-4 sm:p-6">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 space-y-1 break-words">
            <h3 className="text-lg font-semibold">{p.name}</h3>
            <Link className="text-sm underline underline-offset-4" href={`/employer/job-listings/${p.jobId}`}>{title}</Link>
            <p className="text-sm text-muted-foreground">
              {p.wage != null && p.wageInterval && formatWage(p.wage, p.wageInterval)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {p.verified && <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/10 px-3 py-1 font-medium text-teal-800 dark:text-teal-300">
              <BadgeCheck className="size-4" aria-hidden />KORE review verified
            </span>}
            <span className="rounded-full bg-muted px-3 py-1">{stages[p.stage]}</span>
          </div>
        </header>
        <div className="space-y-2 border-l-2 border-teal-600 pl-3 text-sm">
          <h4 className="font-semibold">{recommended ? "Why this profile is recommended" : "Skills comparison"}</h4>
          <p>{p.match.reason}</p>
          {!!p.match.skills.length && <ul aria-label="Skills mentioned in the cover letter" className="flex flex-wrap gap-2">
            {p.match.skills.map(skill => <li key={skill} className="rounded-md border px-2 py-1 text-xs">
              {skill}{p.match.matched.includes(skill) ? " · shared or related" : ""}
            </li>)}
          </ul>}
        </div>
        <details className="space-y-3 text-sm">
          <summary className="cursor-pointer font-medium">View submitted profile</summary>
          <p className="break-all">{p.email}</p>
          {p.introduced && <p>Introduced {date.format(p.introduced)} · {p.rating ? p.rating + "/5" : "Unrated"}</p>}
          {p.letter && <p className="whitespace-pre-wrap break-words">{p.letter}</p>}
          {p.hasCV && <a className="inline-block underline" href={`/api/submissions/${p.jobId}/${encodeURIComponent(p.userId)}?scope=employer`}>Download submitted CV</a>}
        </details>
        {appointment && <p className="flex flex-wrap items-center gap-2 text-sm">
          <CalendarDays className="size-4" aria-hidden />{time.format(appointment)} EAT
          {event.kind === "candidate_confirmed" ? " · Confirmed" : needsChange ? " · Change requested" : " · Awaiting reply"}
        </p>}
        {needsChange && !appointment && <p className="text-sm">Candidate requested a different time.</p>}
        {slots.length > 0 && <p className="text-sm">Available in Kampala time · {slots.map(s => time.format(new Date(s+":00+03:00"))).join(" · ")}</p>}
        {a.stage && <PoolControls id={p.jobId} candidateId={p.userId} pools={p.pools ?? []}
          subscription={!p.recruiterMailId ? "none" : p.recruiterMailId === a.userId ? "mine" : "other"} />}
        <details className="space-y-3 border-t pt-3">
          <summary className="cursor-pointer text-sm font-medium">{a.stage && p.stage === "interested" ?
            (appointment ? "Manage interview" : "Book interview") : "View hiring timeline"}</summary>
          <EmployerInterview viewerId={a.userId} slots={slots} key={p.events.length} id={p.jobId} candidateId={p.userId} canManage={a.stage}
            stage={p.stage} events={p.events} />
        </details>
      </article>,
    }
  })
  return <main className="mx-auto w-full min-w-0 max-w-5xl space-y-6 p-4 sm:p-8">
    <header className="space-y-2">
      <p className="flex items-center gap-2 text-sm text-muted-foreground"><UsersRound className="size-4" aria-hidden />Employer workspace · Uganda</p>
      <h1 className="text-3xl font-semibold tracking-tight">Talent discovery</h1>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
        Each profile is shared for one vacancy. A verified review confirms KORE completed an interview and approved the introduction.
        Recommendations compare cover letter mentions with the role. Check proficiency directly with the candidate.
      </p>
    </header>
    {items.some(i => i.discovery.needsChange) && <p role="status" className="rounded-xl border border-amber-500/50 p-4 text-sm">
      {items.filter(i => i.discovery.needsChange).length} pending interview time change requests. Choose “Time change requested” under Show profiles to review.
    </p>}
    {items.length ? <Shortlist items={items} /> : <div className="space-y-2 rounded-xl border border-dashed p-8 text-center">
      <h2 className="font-medium">No introductions yet</h2>
      <p className="text-sm text-muted-foreground">Candidates appear here after KORE reviews their application and introduces them to your organization.</p>
      <Link className="inline-block underline" href="/employer">View vacancies</Link>
    </div>}
  </main>
}
