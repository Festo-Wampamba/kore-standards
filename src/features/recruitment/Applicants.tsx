import { futureSlots } from "./Planning"
import Link from "next/link"
import { skillMentions } from "../vetting/skills"
import { ReviewerPanel } from "../vetting/ReviewerPanel"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import type { HiringEvent, JobListingTable } from "@/drizzle/schema"
import { actor, type Actor } from "./access"
import { Shortlist } from "./Shortlist"
import { EmployerInterview } from "./EmployerInterview"
import { candidates, employerHistory } from "./workflow"
import { ReviewForm } from "./ReviewForm"

type Job = typeof JobListingTable.$inferSelect
const selectStyle = "rounded-md border bg-background p-2 text-sm"
const stages = { applied: "Applied", interested: "Introduced", interviewed: "Interviewed", denied: "Not selected", hired: "Hired" }

export async function EmployerReview({ job }: { job: Job }) {
  const a = await actor()
  if (!a || a.orgId !== job.organizationId) return null
  return <section className="space-y-4 rounded-xl border p-5">
    <h2 className="text-lg font-semibold">KORE verification</h2>
    {job.approvedAt ? <p>Employer and vacancy verified. Edits require a new review.</p>
      : job.reviewToken ? <p>Submitted to KORE for verification.</p>
      : <>
        <p>Before publication, KORE checks your organization and this vacancy.</p>
        {job.approvalNote && <p className="break-words">Changes requested · {job.approvalNote}</p>}
        {a.request && <ReviewForm id={job.id}>
          <label className="w-full space-y-2 text-sm">Organization registration reference and public contact for verification
            <Textarea name="note" minLength={10} maxLength={1500} required defaultValue={job.reviewRequest ?? ""}
              placeholder="Registered name, business reference and work contact. Leave out personal ID numbers." />
          </label>
          <Button name="action" value="request">Request verification</Button>
        </ReviewForm>}
      </>}
    {job.approvedAt && (a.stage || a.rate) && <>
      <Link className="inline-block text-sm font-medium underline" href="/employer/talent">Discover talent across your vacancies</Link>
      <Applicants id={job.id} a={a} scope="employer" />
    </>}
  </section>
}

export async function Applicants({ id, a, scope, visibleIds }: { id: string, a: Actor, scope: "review" | "employer", visibleIds?: Set<string> }) {
  const review = scope === "review"
  const rows = (await candidates(a, id, scope)).filter(row =>
    !review || (row.userId !== a.userId && (!visibleIds || visibleIds.has(row.userId))))
  const histories = new Map<string, HiringEvent[]>()
  if (!review && rows.length) {
    for (const { event } of await employerHistory(a,id)) {
      const history = histories.get(event.userId) ?? []
      history.push(event)
      histories.set(event.userId,history)
    }
  }
  const items = rows.map(row => {
    const skills = !review && row.letter ? skillMentions(row.letter) : []
    const events = histories.get(row.userId) ?? []
    const content = <article id={review ? `case-${id}-${row.userId}` : undefined} className="scroll-mt-5 target:ring-2 target:ring-primary min-w-0 space-y-4 rounded-lg border p-4" key={row.userId}>
      <div className="flex flex-wrap items-center gap-3">
        <h4 className="font-medium">{row.name}</h4>
        <Badge variant="secondary">{events[0]?.kind === "candidate_confirmed" ? "Interview confirmed" : events[0]?.kind === "candidate_change_requested" ? "Time change requested" : events[0]?.scheduledAt ? "Interview scheduled" : stages[row.stage]}</Badge>
        <span className="text-sm">{row.rating ? "★ " + row.rating + "/5" : "Unrated"}</span>
        <span className="text-muted-foreground text-sm">Applied {row.date.toLocaleDateString("en-UG", { timeZone: "Africa/Kampala" })}</span>
      </div>
      <p className="break-all text-sm">{row.email}</p>
      {skills.length > 0 && <div className="space-y-2">
        <p className="text-sm text-muted-foreground">Mentioned in the cover letter · Verify during interview</p>
        <ul className="flex flex-wrap gap-2">{skills.map(skill =>
          <li key={skill}><Badge variant="outline">{skill}</Badge></li>)}</ul>
      </div>}
      {row.letter && <details><summary className="cursor-pointer">Cover letter</summary>
        <p className="mt-2 whitespace-pre-wrap break-words text-sm">{row.letter}</p></details>}
      {row.resume ? <a className="inline-block text-sm underline" href={`/api/submissions/${id}/${encodeURIComponent(row.userId)}?scope=${scope}`}>Download submitted CV</a>
        : <p>Submitted CV unavailable</p>}
      {review ? <ReviewerPanel a={a} jobId={id} candidateId={row.userId} resume={!!row.resume} /> : <>
        <EmployerInterview viewerId={a.userId} slots={futureSlots(row.slots)} key={events.length} id={id} candidateId={row.userId} stage={row.stage} canManage={a.stage} events={events} />
        {a.rate && <ReviewForm id={id}>
          <input type="hidden" name="candidateId" value={row.userId} />
          <select className={selectStyle} name="rating" aria-label="Applicant rating" defaultValue={row.rating ?? 0}>
            <option value={0}>Unrated</option>
            {[1,2,3,4,5].map(n => <option key={n} value={n}>{n} / 5</option>)}
          </select>
          <Button name="action" value="rate" variant="outline">Save rating</Button>
        </ReviewForm>}
      </>}
    </article>
    return {id:row.userId, skills, name:row.name, rating:row.rating, stage:row.stage, scheduled:!!events[0]?.scheduledAt, content}
  })
  return <div className="space-y-4">
    {(review || !items.length) && <h3 className="font-semibold">{review ? "Awaiting review" : "KORE shortlist"} ({rows.length})</h3>}
    {!rows.length && <p className="text-muted-foreground text-sm">{review ? "No pending applications." : "Candidates appear here after KORE approval."}</p>}
    {review ? items.map(item => item.content) : !!items.length && <Shortlist items={items} />}
  </div>
}
