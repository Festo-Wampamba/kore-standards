import Image from "next/image"
import Link from "next/link"
import { notFound } from "next/navigation"
import { Suspense } from "react"
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Gauge,
  FileText,
  Link2,
  MapPinned,
  Sparkles,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react"
import { getAdminDashboard } from "@/features/admin/dashboard"
import { readTalentIntelligence, type TalentIntelligence } from "@/features/admin/intelligence"

type AdminPageProps = PageProps<"/admin">
type Dashboard = NonNullable<Awaited<ReturnType<typeof getAdminDashboard>>>
type Tab = "overview" | "users" | "organizations" | "subscriptions" | "audit" | "intelligence"

const tabs: Array<{ id: Tab; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "users", label: "Users" },
  { id: "organizations", label: "Organizations" },
  { id: "subscriptions", label: "Subscriptions" },
  { id: "audit", label: "Audit log" },
  { id: "intelligence", label: "Talent intelligence" },
]

const tabDescriptions: Record<Tab, string> = {
  overview: "Track participation and hiring activity in the Uganda pilot.",
  users: "Review account access and linked identity state.",
  organizations: "Verify the organizations publishing on KORE.",
  subscriptions: "Change an employer’s plan, set an expiry or suspend listing privileges.",
  audit: "A traceable record of administrative changes.",
  intelligence: "Track demand, assessment progress and hiring outcomes across Uganda.",
}

export default function AdminPage(props: AdminPageProps) {
  return (
    <div className="min-h-screen bg-[#07131a] text-slate-100">
      <div className="mx-auto flex min-h-screen max-w-[1680px]">
        <aside className="hidden w-64 shrink-0 border-r border-white/10 bg-[#091820] lg:flex lg:flex-col">
          <div className="border-b border-white/10 px-6 py-6">
            <Link href="/admin" className="group inline-flex items-center gap-3" aria-label="KORE admin home">
              <Image src="/kore.svg" alt="" width={40} height={40} />
              <span>
                <span className="block text-sm font-semibold tracking-[0.2em] text-white">KORE</span>
                <span className="block text-xs text-slate-400">Central admin</span>
              </span>
            </Link>
          </div>
          <div className="flex-1 px-4 py-6">
            <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Workspace</p>
            <nav className="mt-3 space-y-1" aria-label="Admin navigation">
              {tabs.map(tab => (
                <Link
                  key={tab.id}
                  href={tab.id === "overview" ? "/admin" : `/admin?tab=${tab.id}`}
                  className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 transition hover:bg-white/[0.06] hover:text-white"
                >
                  <NavIcon tab={tab.id} />
                  <span>{tab.label}</span>
                </Link>
              ))}
            </nav>
            <div className="mt-8 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.06] p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-emerald-300">
                <ShieldCheck className="size-4" aria-hidden="true" />
                Protected workspace
              </div>
              <p className="mt-2 text-xs leading-5 text-slate-400">Changes are recorded with an administrator reason.</p>
            </div>
          </div>
          <div className="border-t border-white/10 px-6 py-5">
            <Link href="/review" className="group flex items-center justify-between text-sm text-slate-300 transition hover:text-white">
              <span className="inline-flex items-center gap-2">
                <ClipboardCheck className="size-4 text-emerald-300" aria-hidden="true" />
                Review desk
              </span>
              <ArrowUpRight className="size-4 text-slate-500 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="border-b border-white/10 bg-[#091820]/80 px-4 py-4 backdrop-blur sm:px-6 lg:px-10">
            <div className="flex items-center justify-between gap-4">
              <Link href="/admin" className="inline-flex items-center gap-2 lg:hidden" aria-label="KORE admin home">
                <span className="grid size-8 place-items-center rounded-xl bg-emerald-400 text-xs font-black text-[#062019]">K</span>
                <span className="text-sm font-semibold tracking-[0.18em] text-white">KORE ADMIN</span>
              </Link>
              <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex lg:ml-auto">
                <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                Kampala time · UTC+03:00
              </div>
              <Link
                href="/review"
                className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-emerald-300/30 hover:text-white lg:hidden"
              >
                Review desk
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </header>

          <Suspense fallback={<DashboardSkeleton />}>
            <AdminDashboard searchParams={props.searchParams} />
          </Suspense>
        </main>
      </div>
    </div>
  )
}

async function AdminDashboard({ searchParams }: Pick<AdminPageProps, "searchParams">) {
  const dashboard = await getAdminDashboard()
  if (!dashboard) notFound()

  const params = await searchParams
  const requestedTab = firstParam(params.tab)
  const tab: Tab = isTab(requestedTab) ? requestedTab : "overview"
  const updated = firstParam(params.updated) === "1"
  const error = firstParam(params.error) === "1"

  return (
    <div className="px-4 py-7 sm:px-6 sm:py-9 lg:px-10 lg:py-12">
      <div className="mx-auto max-w-[1320px]">
        <div className="flex flex-col justify-between gap-6 xl:flex-row xl:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-300">Operations / administration</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">KORE central dashboard</h1>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">Manage the people, organizations and entitlements that keep the Uganda job marketplace trustworthy.</p>
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-2">
              <Activity className="size-3.5 text-emerald-300" aria-hidden="true" />
              Live operational data
            </span>
          </div>
        </div>

        {(updated || error) && (
          <div className="mt-7 space-y-3">
            {updated && (
              <p role="status" className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/[0.08] px-4 py-3 text-sm text-emerald-200">
                <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                Change saved and added to the audit log.
              </p>
            )}
            {error && (
              <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-400/[0.08] px-4 py-3 text-sm text-rose-200">
                Change declined. The record may have changed, or the supplied reason and revision were not accepted.
              </p>
            )}
          </div>
        )}

        <div className="mt-8 overflow-x-auto border-b border-white/10">
          <nav className="flex min-w-max gap-1" aria-label="Dashboard sections">
            {tabs.map(item => {
              const active = item.id === tab
              return (
                <Link
                  key={item.id}
                  href={item.id === "overview" ? "/admin" : `/admin?tab=${item.id}`}
                  aria-current={active ? "page" : undefined}
                  className={`relative px-4 py-3 text-sm font-medium transition ${active ? "text-white" : "text-slate-500 hover:text-slate-200"}`}
                >
                  {item.label}
                  {active && <span className="absolute inset-x-3 -bottom-px h-0.5 rounded-full bg-emerald-300" />}
                </Link>
              )
            })}
          </nav>
        </div>

        <div className="mt-8">
          <div className="mb-6 flex flex-col gap-1">
            <h2 className="text-xl font-semibold text-white">{tabs.find(item => item.id === tab)?.label}</h2>
            <p className="text-sm text-slate-500">{tabDescriptions[tab]}</p>
          </div>
          {tab === "overview" && <Overview dashboard={dashboard} />}
          {tab === "users" && <UsersPanel users={dashboard.users} />}
          {tab === "organizations" && <OrganizationsPanel organizations={dashboard.organizations} />}
          {tab === "subscriptions" && <SubscriptionsPanel organizations={dashboard.organizations} />}
          {tab === "audit" && <AuditPanel events={dashboard.events} />}
          {tab === "intelligence" && <TalentIntelligencePanel intelligence={await readTalentIntelligence()} />}
        </div>
      </div>
    </div>
  )
}

function Overview({ dashboard }: { dashboard: Dashboard }) {
  const stats = [
    { label: "Users", value: dashboard.stats.users, hint: "registered accounts", icon: Users, tone: "text-sky-300", wash: "bg-sky-400/[0.10]" },
    { label: "Organizations", value: dashboard.stats.organizations, hint: "employer records", icon: Building2, tone: "text-violet-300", wash: "bg-violet-400/[0.10]" },
    { label: "Verified", value: dashboard.stats.verified, hint: "organizations cleared", icon: ShieldCheck, tone: "text-emerald-300", wash: "bg-emerald-400/[0.10]" },
    { label: "Published", value: dashboard.stats.published, hint: "live vacancies", icon: ClipboardCheck, tone: "text-amber-300", wash: "bg-amber-400/[0.10]" },
    { label: "Applications", value: dashboard.stats.applications, hint: "submitted applications", icon: FileText, tone: "text-rose-300", wash: "bg-rose-400/[0.10]" },
    { label: "Linked", value: dashboard.stats.linked, hint: "linked identities", icon: Link2, tone: "text-cyan-300", wash: "bg-cyan-400/[0.10]" },
  ] as const

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {stats.map(stat => {
          const Icon = stat.icon
          return (
            <div key={stat.label} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 transition hover:border-white/20 hover:bg-white/[0.05]">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-slate-400">{stat.label}</p>
                  <p className="mt-3 text-3xl font-semibold tracking-tight text-white">{stat.value}</p>
                  <p className="mt-1 text-xs text-slate-500">{stat.hint}</p>
                </div>
                <span className={`grid size-10 place-items-center rounded-xl ${stat.wash} ${stat.tone}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
        <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Control centre</p>
              <h3 className="mt-2 text-lg font-semibold text-white">Keep the marketplace reviewable</h3>
            </div>
            <ShieldCheck className="size-5 text-emerald-300" aria-hidden="true" />
          </div>
          <div className="mt-6 grid gap-3 sm:grid-cols-3">
            <MetricCallout label="Verified organizations" value={dashboard.stats.verified} />
            <MetricCallout label="Linked identities" value={dashboard.stats.linked} />
            <MetricCallout label="Published vacancies" value={dashboard.stats.published} />
          </div>
          <div className="mt-6 rounded-xl border border-white/10 bg-black/10 p-4 text-sm leading-6 text-slate-400">
            Give a reason for each change. KORE records it in the audit log. Leave out personal details and credentials.
          </div>
        </section>

        <section className="rounded-2xl border border-white/10 bg-white/[0.035] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Next action</p>
              <h3 className="mt-2 text-lg font-semibold text-white">Vacancy review desk</h3>
            </div>
            <ClipboardCheck className="size-5 text-emerald-300" aria-hidden="true" />
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-400">Review employer verification requests and vacancy submissions from the dedicated workflow.</p>
          <Link href="/review" className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-300 px-4 py-2.5 text-sm font-semibold text-[#062019] transition hover:bg-emerald-200">
            Open review desk
            <ArrowUpRight className="size-4" aria-hidden="true" />
          </Link>
        </section>
      </div>
    </div>
  )
}

function TalentIntelligencePanel({ intelligence }: { intelligence: TalentIntelligence }) {
  const cards = [
    { label: "Published vacancies", value: intelligence.stats.publishedVacancies, hint: "approved and verified", icon: MapPinned, tone: "text-sky-300", wash: "bg-sky-400/[0.10]" },
    { label: "Applications", value: intelligence.stats.applications, hint: "public pilot roles", icon: FileText, tone: "text-violet-300", wash: "bg-violet-400/[0.10]" },
    { label: "Assessed applications", value: intelligence.stats.assessedApplications, hint: `${intelligence.stats.assessmentCoverage}% coverage`, icon: Sparkles, tone: "text-emerald-300", wash: "bg-emerald-400/[0.10]" },
    { label: "Advance rate", value: intelligence.stats.advanceRate == null ? "—" : `${intelligence.stats.advanceRate}%`, hint: "advance / decline outcomes", icon: Gauge, tone: "text-amber-300", wash: "bg-amber-400/[0.10]" },
  ] as const
  const maxDistrictApplications = Math.max(1, ...intelligence.districts.map(row => row.applications))
  const maxSkillDemand = Math.max(1, ...intelligence.skills.map(row => row.vacancies))
  const outcomeLabels: Record<keyof TalentIntelligence["outcomes"], string> = {
    advance: "Advance",
    retry: "Retry",
    decline: "Decline",
    pending: "Pending",
  }
  const outcomeTones: Record<keyof TalentIntelligence["outcomes"], string> = {
    advance: "bg-emerald-300",
    retry: "bg-amber-300",
    decline: "bg-rose-300",
    pending: "bg-sky-300",
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-emerald-300/15 bg-gradient-to-br from-emerald-400/[0.12] via-white/[0.035] to-sky-400/[0.08] p-5 sm:p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-emerald-300">
              <BarChart3 className="size-4" aria-hidden="true" />
              Uganda pilot
            </div>
            <h3 className="mt-3 text-xl font-semibold text-white">Talent intelligence for Uganda</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">These figures cover published vacancies from verified employers. Each application contributes only its latest submitted assessment.</p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-emerald-300/20 bg-emerald-300/10 px-3 py-2 text-xs font-medium text-emerald-200">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            Aggregate only
          </span>
        </div>
      </section>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(card => {
          const Icon = card.icon
          return (
            <div key={card.label} className="rounded-2xl border border-white/10 bg-white/[0.035] p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-slate-400">{card.label}</p>
                  <p className="mt-3 text-3xl font-semibold tracking-tight text-white">{typeof card.value === "number" ? formatCount(card.value) : card.value}</p>
                  <p className="mt-1 text-xs text-slate-500">{card.hint}</p>
                </div>
                <span className={`grid size-10 place-items-center rounded-xl ${card.wash} ${card.tone}`}>
                  <Icon className="size-5" aria-hidden="true" />
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.08fr_0.92fr]">
        <Panel>
          <PanelHeader title="District demand" description="Published vacancies and applications by Uganda district. Remote or missing locations stay clearly labelled." />
          {intelligence.districts.length === 0 ? <EmptyState label="No published vacancies yet." /> : (
            <div className="divide-y divide-white/10">
              {intelligence.districts.slice(0, 8).map(row => (
                <div key={row.district} className="px-5 py-4 sm:px-6">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-white">{row.district}</p>
                      <p className="mt-1 text-xs text-slate-500">{formatCount(row.vacancies)} {row.vacancies === 1 ? "vacancy" : "vacancies"} · {formatCount(row.assessments)} assessed</p>
                    </div>
                    <span className="shrink-0 text-right text-sm font-semibold text-slate-200">{formatCount(row.applications)}<span className="ml-1 text-xs font-normal text-slate-500">apps</span></span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
                    <span className="block h-full rounded-full bg-sky-300" style={{ width: `${(row.applications / maxDistrictApplications) * 100}%` }} />
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                    <span>{row.advanceRate == null ? "No final decisions yet" : `${row.advanceRate}% advance rate`}</span>
                    <span>{formatCount(row.advances)} advanced</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Skill demand" description="Distinct published vacancies mentioning a supported skill in the vacancy description." />
          {intelligence.skills.length === 0 ? <EmptyState label="No supported skills found in published descriptions." /> : (
            <div className="divide-y divide-white/10">
              {intelligence.skills.slice(0, 8).map(row => (
                <div key={row.skill} className="px-5 py-4 sm:px-6">
                  <div className="flex items-center justify-between gap-4">
                    <span className="truncate text-sm font-medium text-white">{row.skill}</span>
                    <span className="shrink-0 text-sm text-slate-300">{formatCount(row.vacancies)} <span className="text-xs text-slate-500">{row.vacancies === 1 ? "vacancy" : "vacancies"}</span></span>
                  </div>
                  <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true">
                    <span className="block h-full rounded-full bg-emerald-300" style={{ width: `${(row.vacancies / maxSkillDemand) * 100}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">Mentioned in {row.share}% of published vacancies</p>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.05fr_0.95fr]">
        <Panel>
          <PanelHeader title="Assessment outcomes" description="The latest submitted assessment for each application." />
          <div className="space-y-4 px-5 py-5 sm:px-6">
            {(Object.keys(outcomeLabels) as Array<keyof TalentIntelligence["outcomes"]>).map(key => {
              const count = intelligence.outcomes[key]
              const total = Math.max(1, intelligence.stats.assessments)
              return (
                <div key={key}>
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="inline-flex items-center gap-2 text-slate-300"><span className={`size-2 rounded-full ${outcomeTones[key]}`} aria-hidden="true" />{outcomeLabels[key]}</span>
                    <span className="font-medium text-white">{formatCount(count)} <span className="text-xs font-normal text-slate-500">{Math.round((count / total) * 100)}%</span></span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]" aria-hidden="true"><span className={`block h-full rounded-full ${outcomeTones[key]}`} style={{ width: `${(count / total) * 100}%` }} /></div>
                </div>
              )
            })}
          </div>
        </Panel>

        <Panel>
          <PanelHeader title="Reviewer workload" description="Current queue state from the same latest-assessment view." />
          <div className="grid gap-3 p-5 sm:grid-cols-2 sm:p-6">
            <WorkloadMetric label="Pending review" value={intelligence.workload.pendingReviews} tone="text-sky-200" />
            <WorkloadMetric label="Submitted" value={intelligence.workload.submitted} tone="text-violet-200" />
            <WorkloadMetric label="Scheduled" value={intelligence.workload.scheduled} tone="text-amber-200" />
            <WorkloadMetric label="Human requested" value={intelligence.workload.humanRequested} tone="text-rose-200" />
            <WorkloadMetric label="Reviewed" value={intelligence.workload.reviewed} tone="text-emerald-200" />
            <WorkloadMetric label="Total applications" value={intelligence.workload.totalApplications} tone="text-slate-200" />
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader title="Application outcomes" description="Stage totals for applications attached to published, verified vacancies." />
        <div className="grid gap-3 p-5 sm:grid-cols-5 sm:p-6">
          {(["applied", "interested", "interviewed", "hired", "denied"] as const).map(stage => (
            <div key={stage} className="rounded-xl border border-white/10 bg-black/10 p-4">
              <p className="text-xs capitalize text-slate-500">{stage}</p>
              <p className="mt-2 text-2xl font-semibold text-white">{formatCount(intelligence.applicationStages[stage])}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}

function WorkloadMetric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return <div className="rounded-xl border border-white/10 bg-black/10 p-4"><p className="text-xs text-slate-500">{label}</p><p className={`mt-2 text-2xl font-semibold ${tone}`}>{formatCount(value)}</p></div>
}

function formatCount(value: number) {
  return new Intl.NumberFormat("en-UG").format(value)
}

function MetricCallout({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/10 p-4">
      <p className="text-xs leading-5 text-slate-400">{label}</p>
      <p className="mt-2 text-xl font-semibold text-white">{value}</p>
    </div>
  )
}

function UsersPanel({ users }: { users: Dashboard["users"] }) {
  return (
    <Panel>
      <PanelHeader title="Account access" description={`${users.length} account${users.length === 1 ? "" : "s"} returned by the current directory.`} />
      {users.length === 0 ? <EmptyState label="No users found." /> : (
        <div className="divide-y divide-white/10">
          {users.map(user => (
            <div key={user.id} className="grid gap-5 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sky-400/10 text-sm font-semibold text-sky-200">{initials(user.name)}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium text-white">{user.name}</p>
                    <StatusBadge tone={user.suspended ? "rose" : "emerald"}>{user.suspended ? "Suspended" : "Active"}</StatusBadge>
                    {user.linked && <StatusBadge tone="sky">Linked</StatusBadge>}
                  </div>
                  <p className="mt-1 truncate text-sm text-slate-400">{user.email}</p>
                  <p className="mt-1 break-all text-xs text-slate-600">{user.id}</p>
                </div>
              </div>
              <ChangeDetails summary={user.suspended ? "Restore access" : "Suspend access"} destructive={!user.suspended}>
                <ChangeForm action={user.suspended ? "restore-user" : "suspend-user"} targetId={user.id} submitLabel={user.suspended ? "Restore user" : "Suspend user"} destructive={!user.suspended} />
              </ChangeDetails>
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}

function OrganizationsPanel({ organizations }: { organizations: Dashboard["organizations"] }) {
  return (
    <Panel>
      <PanelHeader title="Organization verification" description={`${organizations.length} organization${organizations.length === 1 ? "" : "s"} returned by the current directory.`} />
      {organizations.length === 0 ? <EmptyState label="No organizations found." /> : (
        <div className="divide-y divide-white/10">
          {organizations.map(organization => (
            <div key={organization.id} className="grid gap-5 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-6">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-violet-400/10 text-violet-200"><Building2 className="size-5" aria-hidden="true" /></span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate font-medium text-white">{organization.name}</p>
                    <StatusBadge tone={organization.verified ? "emerald" : "amber"}>{organization.verified ? "Verified" : "Needs verification"}</StatusBadge>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-400">
                    <span>{organization.members} {organization.members === 1 ? "member" : "members"}</span>
                    <span>{organization.subscription ? `${organization.subscription.slug} · ${organization.subscription.status}` : "No subscription"}</span>
                  </div>
                  <p className="mt-1 break-all text-xs text-slate-600">{organization.id}</p>
                </div>
              </div>
              {!organization.verified ? (
                <ChangeDetails summary="Verify organization">
                  <ChangeForm action="verify-organization" targetId={organization.id} submitLabel="Verify organization" />
                </ChangeDetails>
              ) : (
                <span className="inline-flex items-center gap-2 text-sm text-emerald-200"><CheckCircle2 className="size-4" aria-hidden="true" />Verified</span>
              )}
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}

function SubscriptionsPanel({ organizations }: { organizations: Dashboard["organizations"] }) {
  const subscriptions = organizations.filter(organization => organization.subscription !== null)
  return (
    <Panel>
      <PanelHeader title="Employer entitlements" description="Use the current revision when changing a subscription to prevent stale updates." />
      {subscriptions.length === 0 ? <EmptyState label="No subscription records found." /> : (
        <div className="divide-y divide-white/10">
          {subscriptions.map(organization => {
            const subscription = organization.subscription
            if (!subscription) return null
            const currentPlan = planValue(subscription.slug, subscription.status)
            return (
              <div key={organization.id} className="grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(360px,0.95fr)] lg:items-start">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-cyan-400/10 text-cyan-200"><Building2 className="size-5" aria-hidden="true" /></span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate font-medium text-white">{organization.name}</p>
                      <StatusBadge tone={subscription.status === "active" ? "emerald" : "amber"}>{subscription.status}</StatusBadge>
                    </div>
                    <p className="mt-2 text-sm text-slate-400">Plan <span className="font-medium text-slate-200">{subscription.slug}</span> · revision <span className="font-medium text-slate-200">{subscription.revision}</span></p>
                    <p className="mt-1 text-sm text-slate-500">{subscription.expiresAt ? `Expires ${formatKampalaDate(subscription.expiresAt)}` : "No expiry recorded"}</p>
                    <p className="mt-1 break-all text-xs text-slate-600">{organization.id}</p>
                  </div>
                </div>
                <SubscriptionForm organizationId={organization.id} revision={subscription.revision} currentPlan={currentPlan} expiresAt={subscription.expiresAt} />
              </div>
            )
          })}
        </div>
      )}
    </Panel>
  )
}

function SubscriptionForm({ organizationId, revision, currentPlan, expiresAt }: { organizationId: string; revision: number; currentPlan: string; expiresAt: Date | null }) {
  return (
    <form method="post" action="/admin/change" className="rounded-xl border border-white/10 bg-black/10 p-4">
      <input type="hidden" name="action" value="subscription" />
      <input type="hidden" name="targetId" value={organizationId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-slate-400">Current revision
          <input className="mt-2 block w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/20" type="number" name="revision" readOnly min={1} required defaultValue={revision} />
        </label>
        <label className="text-xs font-medium text-slate-400">New plan
          <select className="mt-2 block w-full rounded-lg border border-white/10 bg-[#0b2028] px-3 py-2 text-sm text-white outline-none transition focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/20" name="plan" required defaultValue={currentPlan}>
            <option value="" disabled>Choose a plan</option>
            <option value="free_org">Free organization</option>
            <option value="enterprise">Enterprise</option>
            <option value="suspend">Suspend entitlements</option>
          </select>
        </label>
      </div>
      <label className="mt-3 block text-xs font-medium text-slate-400">Expiry in Kampala time <span className="font-normal text-slate-600">(optional)</span>
        <input className="mt-2 block w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/20" type="datetime-local" name="expiry" defaultValue={toKampalaDateTimeLocal(expiresAt)} />
      </label>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <label className="flex min-w-0 flex-1 flex-col text-xs font-medium text-slate-400">Reason
          <input className="mt-2 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/20" type="text" name="reason" minLength={5} maxLength={200} required placeholder="Why is this change necessary?" />
        </label>
        <button type="submit" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-300 px-3.5 py-2.5 text-sm font-semibold text-[#062019] transition hover:bg-emerald-200 focus:outline-none focus:ring-2 focus:ring-emerald-300/60 focus:ring-offset-2 focus:ring-offset-[#091820]">Apply change <ArrowUpRight className="size-4" aria-hidden="true" /></button>
      </div>
    </form>
  )
}

function AuditPanel({ events }: { events: Dashboard["events"] }) {
  return (
    <Panel>
      <PanelHeader title="Administrative audit log" description="The latest 100 changes made through this dashboard, in Kampala time." />
      {events.length === 0 ? <EmptyState label="No administrative events recorded." /> : (
        <div className="divide-y divide-white/10">
          {events.map(event => (
            <div key={event.id} className="grid gap-4 px-5 py-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge tone="sky">{event.action}</StatusBadge>
                  <span className="text-xs text-slate-500">{formatKampalaDate(event.createdAt)}</span>
                </div>
                <p className="mt-3 text-sm text-slate-300">{event.reason}</p>
                <dl className="mt-3 grid gap-1 text-xs text-slate-500 sm:grid-cols-2">
                  <div><dt className="inline text-slate-600">Actor </dt><dd className="inline break-all text-slate-400">{event.actorId}</dd></div>
                  <div><dt className="inline text-slate-600">Target </dt><dd className="inline break-all text-slate-400">{event.targetId}</dd></div>
                </dl>
              </div>
              <span className="inline-flex items-center gap-2 text-xs text-slate-600"><Activity className="size-3.5" aria-hidden="true" />{event.id}</span>
            </div>
          ))}
        </div>
      )}
    </Panel>
  )
}

function Panel({ children }: { children: React.ReactNode }) {
  return <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.035]">{children}</section>
}

function PanelHeader({ title, description }: { title: string; description: string }) {
  return <div className="border-b border-white/10 px-5 py-5 sm:px-6"><h3 className="font-semibold text-white">{title}</h3><p className="mt-1 text-sm text-slate-500">{description}</p></div>
}

function EmptyState({ label }: { label: string }) {
  return <div className="px-5 py-12 text-center text-sm text-slate-500 sm:px-6">{label}</div>
}

function ChangeDetails({ summary, destructive = false, children }: { summary: string; destructive?: boolean; children: React.ReactNode }) {
  return (
    <details className="group relative w-full sm:w-auto">
      <summary className={`flex cursor-pointer list-none items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition [&::-webkit-details-marker]:hidden ${destructive ? "border-rose-300/20 bg-rose-400/[0.08] text-rose-200 hover:border-rose-300/40 hover:bg-rose-400/[0.14]" : "border-emerald-300/20 bg-emerald-400/[0.08] text-emerald-200 hover:border-emerald-300/40 hover:bg-emerald-400/[0.14]"}`}>
        {summary}
        <ArrowUpRight className="size-3.5 transition group-open:rotate-45" aria-hidden="true" />
      </summary>
      <div className="mt-3 min-w-0 rounded-xl border border-white/10 bg-black/10 p-3 sm:absolute sm:z-10 sm:w-80 sm:-translate-x-64">{children}</div>
    </details>
  )
}

function ChangeForm({ action, targetId, submitLabel, destructive = false }: { action: "suspend-user" | "restore-user" | "verify-organization"; targetId: string; submitLabel: string; destructive?: boolean }) {
  return (
    <form method="post" action="/admin/change" className="space-y-3">
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="targetId" value={targetId} />
      <label className="block text-xs font-medium text-slate-400">Reason
        <textarea className="mt-2 block min-h-20 w-full resize-y rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white outline-none transition placeholder:text-slate-600 focus:border-emerald-300/60 focus:ring-2 focus:ring-emerald-300/20" name="reason" minLength={5} maxLength={200} required placeholder="Why is this change necessary?" />
      </label>
      <button type="submit" className={`inline-flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2.5 text-sm font-semibold transition focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-[#091820] ${destructive ? "bg-rose-300 text-rose-950 hover:bg-rose-200 focus:ring-rose-300/60" : "bg-emerald-300 text-[#062019] hover:bg-emerald-200 focus:ring-emerald-300/60"}`}>
        {submitLabel}
        <ArrowUpRight className="size-4" aria-hidden="true" />
      </button>
    </form>
  )
}

function StatusBadge({ children, tone }: { children: React.ReactNode; tone: "emerald" | "rose" | "sky" | "amber" }) {
  const classes = {
    emerald: "border-emerald-300/20 bg-emerald-400/10 text-emerald-200",
    rose: "border-rose-300/20 bg-rose-400/10 text-rose-200",
    sky: "border-sky-300/20 bg-sky-400/10 text-sky-200",
    amber: "border-amber-300/20 bg-amber-400/10 text-amber-200",
  }[tone]
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${classes}`}>{children}</span>
}

function NavIcon({ tab }: { tab: Tab }) {
  const Icon = tab === "intelligence" ? BarChart3 : tab === "users" ? UserRound : tab === "organizations" || tab === "subscriptions" ? Building2 : tab === "audit" ? FileText : Activity
  return <Icon className="size-4 text-slate-500 transition group-hover:text-emerald-300" aria-hidden="true" />
}

function isTab(value: string | undefined): value is Tab {
  return value != null && tabs.some(tab => tab.id === value)
}

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value
}

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.slice(0, 2).map(part => part[0]?.toUpperCase()).join("") || "?"
}

function planValue(slug: string, status: string) {
  if (status === "suspended" || status === "suspend") return "suspend"
  if (slug === "free_org" || slug === "enterprise") return slug
  return ""
}

function formatKampalaDate(value: Date) {
  return new Intl.DateTimeFormat("en-UG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kampala",
  }).format(value)
}

function toKampalaDateTimeLocal(value: Date | null) {
  if (!value) return undefined
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Africa/Kampala",
  }).formatToParts(value).reduce<Record<string, string>>((result, part) => {
    if (part.type !== "literal") result[part.type] = part.value
    return result
  }, {})
  if (!parts.year || !parts.month || !parts.day || !parts.hour || !parts.minute) return undefined
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`
}

function DashboardSkeleton() {
  return (
    <div className="px-4 py-7 sm:px-6 sm:py-9 lg:px-10 lg:py-12">
      <div className="mx-auto max-w-[1320px] animate-pulse space-y-8">
        <div className="space-y-3"><div className="h-3 w-48 rounded bg-white/10" /><div className="h-10 w-80 rounded bg-white/10" /><div className="h-4 w-full max-w-xl rounded bg-white/10" /></div>
        <div className="h-12 rounded border-b border-white/10 bg-white/[0.03]" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 6 }, (_, index) => <div key={index} className="h-32 rounded-2xl border border-white/10 bg-white/[0.035]" />)}</div>
      </div>
    </div>
  )
}
