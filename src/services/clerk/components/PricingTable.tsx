import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  getCurrentOrganizationListingUsage,
  type CurrentOrganizationListingUsage,
} from "@/features/jobListings/lib/planfeatureHelpers"
import { getPublishedListingLimit } from "@/features/jobListings/lib/planLimits"
import { getSubscriptionDetails } from "@/services/identity/dashboard"
import { getLocalPlan } from "@/services/identity/localPlan"
import { getTrialSession } from "@/services/identity/session"
import { PricingTable as ClerkPricingTable } from "@clerk/nextjs"
import Link from "next/link"

type TrialSession = NonNullable<Awaited<ReturnType<typeof getTrialSession>>>
type LocalPlan = NonNullable<Awaited<ReturnType<typeof getLocalPlan>>>
type SubscriptionDetails = NonNullable<Awaited<ReturnType<typeof getSubscriptionDetails>>>

export async function PricingTable() {
  const trial = await getTrialSession()
  if (trial) {
    const usage = await getCurrentOrganizationListingUsage()
    const clerkPlan = trial.orgId?.startsWith("org_") && trial.plan
    if (clerkPlan) {
      const subscription = await getSubscriptionDetails()
      return (
        <LocalPricingTable
          organizationName={trial.orgName}
          role={trial.role}
          plan={clerkPlan}
          usage={usage}
          subscription={subscription}
          showInviteLink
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
    const subscription = await getSubscriptionDetails()
    return (
      <LocalPricingTable
        organizationName={localPlan.orgName}
        plan={localPlan.plan}
        usage={usage}
        subscription={subscription}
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
  organizationName, plan, usage, role, subscription, showInviteLink,
}: {
  organizationName: string | null
  plan: LocalPlan["plan"]
  usage: CurrentOrganizationListingUsage | null
  role?: TrialSession["role"]
  subscription: Awaited<ReturnType<typeof getSubscriptionDetails>>
  showInviteLink?: boolean
}) {
  const membership = subscription?.role ?? role
  const status = subscription?.status ?? "missing"

  return (
    <div className="grid w-full max-w-2xl gap-4">
      <Card>
        <CardHeader className="gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Subscription dashboard</CardTitle>
            <SubscriptionStatusBadge status={status} />
          </div>
          <CardDescription>
            KORE sets the listing limits for {organizationName ?? "your organization"}.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <dl className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Plan</dt>
              <dd className="mt-1 font-medium">{subscription?.slug ?? plan.slug}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Role</dt>
              <dd className="mt-1 font-medium">{formatSubscriptionRole(membership)}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Revision</dt>
              <dd className="mt-1 font-medium">{subscription?.revision ?? "—"}</dd>
            </div>
            <div className="rounded-md border p-3">
              <dt className="text-muted-foreground">Term expiry</dt>
              <dd className="mt-1 font-medium">{formatTermExpiry(subscription?.expiresAt ?? null)}</dd>
              <p className="mt-1 text-muted-foreground">Africa/Kampala (EAT)</p>
            </div>
          </dl>
          {(showInviteLink && membership === "owner") || subscription?.canManage ? (
            <div className="flex flex-wrap gap-x-4 gap-y-2">
              {showInviteLink && membership === "owner" && (
                <Link className="font-medium text-primary underline-offset-4 hover:underline" href="/auth/trial/invite">
                  Manage members and invitations
                </Link>
              )}
              {subscription?.canManage && (
                <Link className="font-medium text-primary underline-offset-4 hover:underline" href="/employer/subscriptions">
                  Manage subscriptions
                </Link>
              )}
            </div>
          ) : null}
        </CardContent>
      </Card>
      <LocalUsagePanel plan={plan} usage={usage} />
    </div>
  )
}

function LocalUsagePanel({
  plan,
  usage,
}: {
  plan: LocalPlan["plan"]
  usage: CurrentOrganizationListingUsage | null
}) {
  const publishedUsage = usage
    ? formatSlotUsage(usage.published, usage.publishedLimit)
    : "Unavailable for this session"
  const featuredUsage = usage
    ? formatSlotUsage(usage.featured, usage.featuredLimit)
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
            <p className="mt-1 text-muted-foreground">Limits set by the subscription above.</p>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Published vacancies</dt>
            <dd className="mt-1 font-medium">{publishedUsage}</dd>
          </div>
          <div className="rounded-md border p-3">
            <dt className="text-muted-foreground">Featured vacancies</dt>
            <dd className="mt-1 font-medium">{featuredUsage}</dd>
          </div>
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

function formatSlotUsage(used: number, limit: number | null) {
  if (limit === Number.POSITIVE_INFINITY) return `${used} used · unlimited remaining`
  if (limit == null) return `${used} used · 0 remaining (not included)`
  return `${used} used · ${Math.max(limit - used, 0)} remaining`
}

function formatSubscriptionRole(role: SubscriptionDetails["role"] | TrialSession["role"] | undefined) {
  if (role === "owner") return "Owner"
  if (role === "reviewer") return "Reviewer"
  return "No active role"
}

function SubscriptionStatusBadge({ status }: { status: SubscriptionDetails["status"] | "missing" }) {
  const label = status[0].toUpperCase() + status.slice(1)
  const variant = status === "active" ? "default" : status === "missing" ? "secondary" : "destructive"
  return <Badge variant={variant}>{label}</Badge>
}

function formatTermExpiry(expiresAt: Date | null) {
  if (!expiresAt) return "No expiry"
  return new Intl.DateTimeFormat("en-UG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Kampala",
  }).format(expiresAt)
}
