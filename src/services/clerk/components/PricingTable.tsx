import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  getCurrentOrganizationListingUsage,
  type CurrentOrganizationListingUsage,
} from "@/features/jobListings/lib/planfeatureHelpers"
import { getPublishedListingLimit } from "@/features/jobListings/lib/planLimits"
import { getLocalPlan } from "@/services/identity/localPlan"
import { getTrialSession } from "@/services/identity/session"
import { PricingTable as ClerkPricingTable } from "@clerk/nextjs"

type TrialSession = NonNullable<Awaited<ReturnType<typeof getTrialSession>>>
type LocalPlan = NonNullable<Awaited<ReturnType<typeof getLocalPlan>>>

export async function PricingTable() {
  const trial = await getTrialSession()
  if (trial) {
    const usage = await getCurrentOrganizationListingUsage()
    const clerkPlan = trial.orgId?.startsWith("org_") && trial.plan
    if (clerkPlan) {
      return (
        <LocalPricingTable
          organizationName={trial.orgName}
          role={trial.role}
          plan={clerkPlan}
          usage={usage}
        />
      )
    }

    return (
      <TrialPricingTable
        organizationName={trial.orgName}
        role={trial.role}
        usage={usage}
      />
    )
  }

  const localPlan = await getLocalPlan()
  if (localPlan) {
    const usage = await getCurrentOrganizationListingUsage()
    return (
      <LocalPricingTable
        organizationName={localPlan.orgName}
        plan={localPlan.plan}
        usage={usage}
      />
    )
  }

  return (
    <ClerkPricingTable
      for="organization"
      newSubscriptionRedirectUrl="/employer/pricing"
    />
  )
}

function LocalPricingTable({
  organizationName, plan, usage, role,
}: {
  organizationName: string | null
  plan: LocalPlan["plan"]
  usage: CurrentOrganizationListingUsage | null
  role?: TrialSession["role"]
}) {
  return (
    <div className="grid w-full max-w-2xl gap-4">
      <Card>
        <CardHeader>
          <CardTitle>KORE employer plan</CardTitle>
          <CardDescription>
            KORE sets the listing limits for {organizationName ?? "your organization"}.
            Manage team membership and permissions in Clerk.
          </CardDescription>
        </CardHeader>
      </Card>
      <LocalUsagePanel plan={plan} usage={usage} membership={role ? formatMembership(role) : undefined} />
    </div>
  )
}

function LocalUsagePanel({
  plan,
  usage,
  membership,
}: {
  plan: LocalPlan["plan"]
  usage: CurrentOrganizationListingUsage | null
  membership?: string
}) {
  const publishedUsage = usage
    ? formatPlanUsage(usage.published, plan.published)
    : "Unavailable for this session"
  const featuredUsage = usage
    ? formatPlanUsage(usage.featured, plan.featured)
    : "Unavailable for this session"

  return (
    <Card>
      <CardHeader>
        <CardTitle>Current plan and usage</CardTitle>
        <CardDescription>Usage is limited to the active employer organization.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Plan</dt>
            <dd className="mt-1 font-medium">{plan.slug}</dd>
            <p className="mt-1 text-muted-foreground">Limits managed by KORE.</p>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Published vacancies</dt>
            <dd className="mt-1 font-medium">{publishedUsage}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Featured vacancies</dt>
            <dd className="mt-1 font-medium">{featuredUsage}</dd>
          </div>
          {membership && (
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Organization membership</dt>
              <dd className="mt-1 font-medium">{membership}</dd>
            </div>
          )}
        </dl>
      </CardContent>
    </Card>
  )
}

function TrialPricingTable({
  organizationName,
  role,
  usage,
}: {
  organizationName: string | null
  role: "owner" | "reviewer" | null
  usage: CurrentOrganizationListingUsage | null
}) {
  // The pilot organization allowance is one standard vacancy. Keep that
  // separate from the effective role entitlement so reviewers can see the
  // organization's allowance without gaining owner-only publish rights.
  const organizationPublishedLimit = getPublishedListingLimit({
    post1: true,
    post3: false,
    post15: false,
  })
  const publishedUsage = usage
    ? formatUsage(usage.published, organizationPublishedLimit)
    : "Unavailable for this session"
  const featuredUsage = usage
    ? formatUsage(usage.featured, usage.featuredLimit)
    : "Unavailable for this session"

  return (
    <div className="grid w-full max-w-2xl gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Uganda pilot plan</CardTitle>
          <CardDescription>
            {organizationName ?? "Your account"} is using KORE during the staging pilot.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p className="rounded-md border border-primary/30 bg-primary/10 p-3">
            Billing is not enabled for the pilot. There are no charges and no payment
            details to manage here.
          </p>
          <p className="text-muted-foreground">
            Pilot organization owners can publish one standard vacancy at a time. There
            is no premium or featured plan in the pilot, and every vacancy still goes
            through KORE review before it appears on the Uganda job board.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Current plan and usage</CardTitle>
          <CardDescription>
            Usage is limited to the active employer organization.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Plan</dt>
              <dd className="mt-1 font-medium">Uganda pilot · standard</dd>
              <p className="mt-1 text-muted-foreground">One published vacancy. No premium features.</p>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Published vacancies</dt>
              <dd className="mt-1 font-medium">{publishedUsage}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Featured vacancies</dt>
              <dd className="mt-1 font-medium">{featuredUsage}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Organization access</dt>
              <dd className="mt-1 font-medium">
                {role === "owner" ? "Owner" : role === "reviewer" ? "Reviewer" : "No active role"}
              </dd>
              <p className="mt-1 text-muted-foreground">
                {role === "owner"
                  ? "You can manage the pilot vacancy within the organization allowance."
                  : role === "reviewer"
                    ? "Reviewers cannot publish vacancies. Ask an owner to manage the pilot vacancy."
                    : "No active organization role is available for this account."}
              </p>
            </div>
          </dl>
        </CardContent>
      </Card>
    </div>
  )
}

function formatUsage(used: number, limit: number | null) {
  if (limit === Number.POSITIVE_INFINITY) return `${used} used · unlimited`
  if (limit == null) return `${used} used · not included`
  return `${used} / ${limit} used`
}

function formatPlanUsage(used: number, limit: number | "unlimited") {
  if (limit === "unlimited") return `${used} used · unlimited`
  return `${used} / ${limit} used`
}

function formatMembership(role: TrialSession["role"]) {
  if (role === "owner") return "Owner"
  if (role === "reviewer") return "Reviewer"
  return "No active role"
}
