import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { Suspense } from "react"
import { ArrowUpRight, CalendarDays, CircleCheck, Clock3, Users } from "lucide-react"
import { actor } from "@/features/recruitment/access"
import { loadAnalytics } from "@/features/recruitment/analytics"

type Props = { searchParams: Promise<{ days?: string | string[] }> }
const periods = [30, 90, 365, null] as const
const count = (value:number) => value.toLocaleString("en-UG")
const percent = (part:number, total:number) => total ? (100 * part / total).toLocaleString("en-UG", { maximumFractionDigits:1 }) + "%" : "—"
const duration = (value:number | null) => value === null ? "—" : value < 0.1 ? "<0.1" :
  value.toLocaleString("en-UG", { maximumFractionDigits:1 })

export default function Page(props: Props) {
  return <Suspense fallback={<main className="p-6" role="status">Loading recruitment analytics…</main>}>
    <Dashboard {...props} />
  </Suspense>
}

async function Dashboard({searchParams}:Props) {
  const a = await actor()
  if (!a?.orgId) redirect("/organization/select")
  if (!a.rate && !a.stage) notFound()
  const param = (await searchParams).days
  const days = param === "all" ? null : param === "365" ? 365 : param === "30" ? 30 : 90
  const report = await loadAnalytics(a, days)
  if (!report) notFound()
  const {totals:t,vacancies} = report
  const steps = [
    ["Introduced", t.introduced], ["Interview booked", t.scheduled],
    ["Candidate confirmed", t.confirmed], ["Interview completed", t.interviewed], ["Hired", t.hired],
  ] as const
  const metrics = [
    [Users,"Introduced",count(t.introduced),"Candidate applications"],
    [CalendarDays,"Open",count(t.open),"Awaiting a final decision"],
    [CircleCheck,"Hired",count(t.hired),t.introduced ? percent(t.hired,t.introduced)+" of introductions" : "No introductions"],
    [Clock3,"Median days to hire",duration(t.medianDays),"Application to confirmed hire"],
  ] as const
  return <main className="mx-auto w-full min-w-0 max-w-6xl space-y-6 p-4 sm:p-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">Employer dashboard</p>
        <h1 className="text-3xl font-semibold tracking-tight">Recruitment analytics</h1>
        <p className="text-sm text-muted-foreground">Track candidates introduced to your organization and their latest outcomes.</p>
      </div>
      <nav aria-label="Introduction period" className="flex flex-wrap gap-1 rounded-xl border bg-muted/30 p-1">
        {periods.map(d => <Link key={d ?? "all"} href={"/employer/analytics?days="+(d ?? "all")}
          aria-current={days === d ? "page" : undefined}
          className={"rounded-lg px-2.5 py-2 text-xs font-medium "+(days === d ? "bg-primary text-primary-foreground" : "hover:bg-muted")}>
          {d ? d+" days" : "All time"}
        </Link>)}
      </nav>
    </header>
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {metrics.map(([Icon,label,value,hint]) => <div key={label} className="rounded-xl border bg-card p-4">
        <dt className="flex items-center justify-between gap-2 text-sm text-muted-foreground">{label}<Icon aria-hidden className="size-4 shrink-0"/></dt>
        <dd className="mt-3 text-3xl font-semibold tabular-nums">{value}</dd>
        <dd className="mt-1 text-xs text-muted-foreground">{hint}</dd>
      </div>)}
    </dl>
    {!t.introduced ? <section className="space-y-3 rounded-xl border border-dashed p-8 text-center">
      <h2 className="text-lg font-medium">No introductions in this period</h2>
      <p className="text-sm text-muted-foreground">Activity appears here once KORE introduces a candidate for an approved vacancy.</p>
      <Link className="inline-block text-sm underline" href={days ? "/employer/analytics?days=all" : "/employer/talent"}>{days ? "Check all time" : "Open talent discovery"}</Link>
    </section> : <>
      <section className="grid overflow-hidden rounded-xl border md:grid-cols-[2fr_1fr]">
        <div className="space-y-4 p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Recruitment funnel</h2>
          {steps.map(([label,n]) => <div key={label} className="space-y-1.5">
            <div className="flex justify-between gap-2 text-sm"><span>{label}</span>
              <span className="tabular-nums"><strong>{count(n)}</strong> <span className="ml-2 text-muted-foreground">{percent(n,t.introduced)}</span></span></div>
            <div className="h-2 rounded-full bg-muted" aria-hidden><div className="h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{width:100*n/t.introduced+"%"}}/></div>
          </div>)}
          <p className="text-xs leading-relaxed text-muted-foreground">Each application counts once per milestone, even after rescheduling. Confirmation is optional. Percentages use all introductions in the selected period.</p>
        </div>
        <div className="space-y-4 bg-muted/40 p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Hiring outcomes</h2>
          <dl className="divide-y">{([["Hired",t.hired],["Not selected",t.declined],["Still open",t.open]] as const).map(([label,n]) =>
            <div key={label} className="flex justify-between py-3 text-sm"><dt>{label}</dt><dd className="font-semibold tabular-nums">{count(n)}</dd></div>)}</dl>
          <Link className="inline-flex items-center gap-1 text-sm font-medium underline" href="/employer/talent">Review candidates <ArrowUpRight className="size-4" aria-hidden/></Link>
        </div>
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Vacancy performance</h2>
        <div className="overflow-x-auto rounded-xl border" tabIndex={0} role="region" aria-label="Vacancy performance">
          <table className="w-full text-right text-sm tabular-nums">
            <thead className="bg-muted/50"><tr>{["Vacancy","Introduced","Interviewed","Hired","Hire rate","Open","Median days to hire"].map(label =>
              <th key={label} scope="col" className="whitespace-nowrap p-3 font-medium first:text-left">{label}</th>)}</tr></thead>
            <tbody>{vacancies.map(v => <tr className="border-t" key={v.jobId}>
              <th scope="row" className="min-w-44 break-words p-3 text-left font-medium"><Link className="underline" href={"/employer/comparison?jobId="+v.jobId}>{v.title}</Link></th>
              <td className="p-3">{count(v.introduced)}</td><td className="p-3">{count(v.interviewed)}</td><td className="p-3">{count(v.hired)}</td>
              <td className="p-3">{percent(v.hired,v.introduced)}</td><td className="p-3">{count(v.open)}</td><td className="p-3">{duration(v.medianDays)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
    </>}
    <footer className="text-xs leading-relaxed text-muted-foreground">Updated {new Date().toLocaleString("en-UG",{timeZone:"Africa/Kampala",dateStyle:"medium",timeStyle:"short"})} EAT · Approved vacancies only. Each vacancy counts separately. A dash means there is no eligible result.</footer>
  </main>
}
