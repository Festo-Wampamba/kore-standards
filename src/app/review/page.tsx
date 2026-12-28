import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  ArrowRightIcon,
  CalendarClockIcon,
  CheckCircle2Icon,
  ClipboardCheckIcon,
  Clock3Icon,
  SearchIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import { JobListingBadges } from "@/features/jobListings/components/JobListingBadges"
import { Applicants } from "@/features/recruitment/Applicants"
import { ReviewForm } from "@/features/recruitment/ReviewForm"
import { actor, reviewerIds } from "@/features/recruitment/access"
import { loadReviewDesk } from "@/features/recruitment/desk-data"
import {
  filterReviewDeskCases,
  filterReviewDeskVacancies,
  formatKampalaDate,
  parseReviewDeskFilters,
  reviewDeskCaseLabel,
  reviewDeskStageLabel,
  summarizeReviewDesk,
  type ReviewDeskFilters,
} from "@/features/recruitment/desk"

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default function ReviewPage(props: Props) {
  return (
    <Suspense fallback={<ReviewDeskLoading />}>
      <Queue {...props} />
    </Suspense>
  )
}

async function Queue({ searchParams }: Props) {
  const a = await actor()
  if (!a || (!a.verifier && !a.reviewer)) notFound()

  // Next 16 exposes request-time searchParams as a Promise. Resolve them
  // before deriving the page state, then load only the already-scoped desk.
  const filters = parseReviewDeskFilters(await searchParams)
  const desk = await loadReviewDesk(a)
  const cases = filterReviewDeskCases(desk.cases, filters)
  const vacancies = filterReviewDeskVacancies(desk.vacancies, desk.cases, filters)
  const summary = summarizeReviewDesk(desk.cases, desk.vacancies)
  const reviewers = reviewerIds()

  return (
    <main className="mx-auto w-full max-w-7xl space-y-8 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
      <a href="#work-queue" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-3 focus:underline">
        Skip to assigned work
      </a>

      <header className="flex flex-col gap-6 border-b pb-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl space-y-3">
          <Link className="text-sm text-muted-foreground underline-offset-4 hover:underline" href="/">
            ← Job board
          </Link>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><ClipboardCheckIcon className="size-4" /> KORE Standards</span>
            <span aria-hidden="true">/</span>
            <span>Reviewer workspace</span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Review desk</h1>
          <p className="max-w-2xl text-sm leading-6 text-muted-foreground sm:text-base">
            Keep assigned interviews moving, with every appointment shown in Kampala time. Candidate answers and reviewer controls remain inside the assigned vacancy.
          </p>
        </div>
        {a.reviewer && <div className="rounded-xl border bg-card px-4 py-3 text-sm shadow-sm">
          <p className="font-medium">Independent reviewer view</p>
          <p className="mt-1 text-muted-foreground">Only vacancies assigned to your KORE account are included.</p>
        </div>}
      </header>

      {a.reviewer && <ReviewerSummary summary={summary} />}

      {a.reviewer && <ReviewFilters filters={filters} vacancies={desk.vacancies} resultCount={cases.length} />}

      {a.verifier && desk.verification.length > 0 && <VerificationRequests reviewers={reviewers} requests={desk.verification} />}

      {a.reviewer && <section id="work-queue" className="scroll-mt-6 space-y-5" aria-labelledby="assigned-work-title">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-medium text-primary">Assigned work</p>
            <h2 id="assigned-work-title" className="text-2xl font-semibold tracking-tight">Your review queue</h2>
            <p className="mt-1 text-sm text-muted-foreground" aria-live="polite">
              {cases.length} of {summary.cases} {summary.cases === 1 ? "case" : "cases"} match the current view across {vacancies.length} {vacancies.length === 1 ? "vacancy" : "vacancies"}.
            </p>
          </div>
          {filters.stage !== "all" || filters.query || filters.vacancy ? <Button asChild variant="outline" size="sm">
            <Link href="/review">Clear filters</Link>
          </Button> : null}
        </div>

        {cases.length > 0 && <CaseQueue cases={cases} />}

        {vacancies.length === 0 ? (
          <EmptyQueue hasAssignments={desk.vacancies.length > 0} />
        ) : (
          <div className="space-y-6">
            {vacancies.map(vacancy => {
              const vacancyCases = cases.filter(item => item.jobId === vacancy.id)
              return <ReviewerVacancy key={vacancy.id} a={a} vacancy={vacancy} visibleCases={vacancyCases} />
            })}
          </div>
        )}
      </section>}

      {a.verifier && desk.verification.length === 0 && !a.reviewer && <section className="rounded-2xl border border-dashed p-8 text-center">
        <ShieldCheckIcon className="mx-auto size-8 text-muted-foreground" />
        <h2 className="mt-3 text-lg font-semibold">No verification requests</h2>
        <p className="mt-1 text-sm text-muted-foreground">New employer verification requests will appear here after an employer submits evidence.</p>
      </section>}
    </main>
  )
}

function ReviewerSummary({ summary }: { summary: ReturnType<typeof summarizeReviewDesk> }) {
  const cards = [
    { label: "Open cases", value: summary.cases, icon: UsersIcon, tone: "text-primary", href: "/review#work-queue" },
    { label: "Scheduled", value: summary.scheduled, icon: CalendarClockIcon, tone: "text-sky-300", href: "/review?stage=scheduled#work-queue" },
    { label: "Due in Kampala", value: summary.due, icon: Clock3Icon, tone: "text-amber-300", href: "/review?stage=due#work-queue" },
    { label: "Vacancies", value: summary.vacancies, icon: ClipboardCheckIcon, tone: "text-emerald-300", href: "/review#work-queue" },
  ] as const

  return <section aria-label="Assigned workload" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {cards.map(card => {
      const Icon = card.icon
      return <Link key={card.label} href={card.href} className="group rounded-2xl border bg-card p-4 shadow-sm transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">{card.label}</span>
          <Icon className={`size-4 ${card.tone}`} />
        </div>
        <div className="mt-3 flex items-end justify-between gap-3">
          <span className="text-3xl font-semibold tracking-tight">{card.value}</span>
          <ArrowRightIcon className="size-4 translate-x-0 text-muted-foreground transition-transform group-hover:translate-x-1" />
        </div>
      </Link>
    })}
  </section>
}

function ReviewFilters({
  filters,
  vacancies,
  resultCount,
}: {
  filters: ReviewDeskFilters
  vacancies: Awaited<ReturnType<typeof loadReviewDesk>>["vacancies"]
  resultCount: number
}) {
  return <section className="rounded-2xl border bg-card p-4 shadow-sm sm:p-5" aria-labelledby="filters-title">
    <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h2 id="filters-title" className="font-semibold">Find assigned cases</h2>
        <p className="text-sm text-muted-foreground">Search a candidate, employer or vacancy. Filtered results never widen your assignment scope.</p>
      </div>
      <span className="text-sm text-muted-foreground" aria-live="polite">{resultCount} matching</span>
    </div>
    <form method="get" className="grid gap-3 md:grid-cols-[minmax(0,1fr)_13rem_16rem_auto] md:items-end">
      <label className="space-y-2 text-sm font-medium" htmlFor="review-search">
        Search
        <span className="relative block">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input id="review-search" name="q" type="search" defaultValue={filters.query} placeholder="Candidate, employer or vacancy" className="h-10 w-full rounded-md border border-input bg-background pl-9 pr-3 text-sm outline-none transition-shadow focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50" />
        </span>
      </label>
      <label className="space-y-2 text-sm font-medium" htmlFor="review-stage">
        Stage
        <select id="review-stage" name="stage" defaultValue={filters.stage} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50">
          {["all", "new", "submitted", "scheduled", "due", "reviewed"].map(stage => <option key={stage} value={stage}>{reviewDeskStageLabel(stage as Parameters<typeof reviewDeskStageLabel>[0])}</option>)}
        </select>
      </label>
      <label className="space-y-2 text-sm font-medium" htmlFor="review-vacancy">
        Vacancy
        <select id="review-vacancy" name="vacancy" defaultValue={filters.vacancy} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50">
          <option value="">All assigned vacancies</option>
          {vacancies.map(vacancy => <option key={vacancy.id} value={vacancy.id}>{vacancy.title}</option>)}
        </select>
      </label>
      <Button type="submit" className="h-10">Apply filters</Button>
    </form>
  </section>
}

function CaseQueue({ cases }: { cases: Awaited<ReturnType<typeof loadReviewDesk>>["cases"] }) {
  return <section aria-label="Filtered assigned cases" className="space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-muted-foreground">Case navigator</h3>
      <span className="text-xs text-muted-foreground">Kampala time · EAT</span>
    </div>
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {cases.map(item => <article id={`case-${item.id}`} key={item.id} className="scroll-mt-6 flex min-w-0 flex-col justify-between gap-4 rounded-xl border bg-card p-4 shadow-sm">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={item.stage === "due" ? "default" : "secondary"}>{reviewDeskCaseLabel(item.stage)}</Badge>
            {item.scheduledAt && <span className="text-xs text-muted-foreground">{formatKampalaDate(item.scheduledAt)}</span>}
          </div>
          <h4 className="truncate font-semibold" title={item.candidateName}>{item.candidateName}</h4>
          <p className="truncate text-sm text-muted-foreground" title={`${item.vacancy} · ${item.employer}`}>{item.vacancy} · {item.employer}</p>
        </div>
        <a href={`#case-${item.jobId}-${item.candidateId}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          Open case <ArrowRightIcon className="size-4" />
        </a>
      </article>)}
    </div>
  </section>
}

function ReviewerVacancy({
  a,
  vacancy,
  visibleCases,
}: {
  a: NonNullable<Awaited<ReturnType<typeof actor>>>
  vacancy: Awaited<ReturnType<typeof loadReviewDesk>>["vacancies"][number]
  visibleCases: Awaited<ReturnType<typeof loadReviewDesk>>["cases"]
}) {
  return <section id={`vacancy-${vacancy.id}`} className="scroll-mt-6 rounded-2xl border bg-card p-5 shadow-sm sm:p-6">
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Assigned to you</Badge>
            <span className="text-sm text-muted-foreground">{vacancy.employer}</span>
          </div>
          <h3 className="break-words text-xl font-semibold sm:text-2xl">{vacancy.title}</h3>
          <div className="flex flex-wrap gap-2"><JobListingBadges jobListing={vacancy} /></div>
        </div>
        <div className="flex shrink-0 items-center gap-2 rounded-lg border bg-background px-3 py-2 text-sm">
          <UsersIcon className="size-4 text-muted-foreground" />
          <span>{visibleCases.length} {visibleCases.length === 1 ? "case" : "cases"} in view</span>
        </div>
      </div>
      <details className="rounded-xl border bg-background/50 p-4">
        <summary className="cursor-pointer text-sm font-medium">Vacancy brief</summary>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{vacancy.description}</p>
      </details>
      <Applicants a={a} id={vacancy.id} scope="review" visibleIds={new Set(visibleCases.map(item => item.candidateId))} />
    </div>
  </section>
}

function VerificationRequests({
  requests,
  reviewers,
}: {
  requests: Awaited<ReturnType<typeof loadReviewDesk>>["verification"]
  reviewers: string[]
}) {
  return <section className="space-y-4" aria-labelledby="verification-title">
    <div>
      <div className="flex items-center gap-2 text-sm font-medium text-primary"><ShieldCheckIcon className="size-4" /> Verifier intake</div>
      <h2 id="verification-title" className="mt-1 text-2xl font-semibold tracking-tight">Employer verification requests</h2>
      <p className="mt-1 text-sm text-muted-foreground">Review the evidence request, then approve the vacancy and assign an independent KORE reviewer.</p>
    </div>
    <div className="grid gap-5 lg:grid-cols-2">
      {requests.map(job => <article id={`verification-${job.id}`} key={job.id} className="space-y-4 rounded-2xl border bg-card p-5 shadow-sm">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">{job.employer}</p>
          <h3 className="text-xl font-semibold">{job.title}</h3>
          <div className="flex flex-wrap gap-2"><JobListingBadges jobListing={job} /></div>
        </div>
        <details className="rounded-xl border bg-background/50 p-4">
          <summary className="cursor-pointer text-sm font-medium">Vacancy description</summary>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground">{job.description}</p>
        </details>
        {job.reviewToken && <>
          <div className="space-y-2">
            <h4 className="font-medium">Employer verification request</h4>
            <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">{job.reviewRequest}</p>
          </div>
          <ReviewForm id={job.id}>
            <input type="hidden" name="token" value={job.reviewToken} />
            <label className="w-full space-y-2 text-sm">Document checks and feedback for the employer
              <Textarea name="note" minLength={10} maxLength={1500} required />
            </label>
            <label className="space-y-2 text-sm">Independent reviewer
              <select className="block w-full rounded-md border bg-background p-2 sm:w-auto" name="reviewer" aria-label="Assign KORE reviewer" defaultValue="">
                <option value="">Choose reviewer</option>
                {reviewers.map(id => <option key={id} value={id}>{id}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button name="action" value="approve" disabled={!reviewers.length}><CheckCircle2Icon className="size-4" /> Verify and approve</Button>
              <Button name="action" value="return" variant="outline">Request changes</Button>
            </div>
          </ReviewForm>
        </>}
      </article>)}
    </div>
  </section>
}

function EmptyQueue({ hasAssignments }: { hasAssignments: boolean }) {
  return <section className="rounded-2xl border border-dashed p-10 text-center">
    <ClipboardCheckIcon className="mx-auto size-8 text-muted-foreground" />
    <h3 className="mt-3 text-lg font-semibold">{hasAssignments ? "No cases match these filters" : "Your queue is clear"}</h3>
    <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{hasAssignments
      ? "Try another stage, vacancy or search term. Assigned vacancies remain available when you clear the filters."
      : "New applications and submitted interviews will appear here when a vacancy is assigned to you."}</p>
  </section>
}

function ReviewDeskLoading() {
  return <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8" aria-busy="true">
    <div className="h-4 w-28 animate-pulse rounded bg-muted" />
    <div className="h-10 w-64 animate-pulse rounded bg-muted" />
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[1, 2, 3, 4].map(value => <div key={value} className="h-28 animate-pulse rounded-2xl bg-muted" />)}</div>
  </main>
}
