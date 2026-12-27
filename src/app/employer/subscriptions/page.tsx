import { Suspense } from "react"
import Link from "next/link"
import { notFound } from "next/navigation"
import { getSubscriptionDetails } from "@/services/identity/dashboard"
import { Button } from "@/components/ui/button"

type Props = PageProps<"/employer/subscriptions">

export default function Page(props: Props) {
  return <Suspense fallback={<p>Loading subscription…</p>}><Manage {...props} /></Suspense>
}

async function Manage({ searchParams }: Props) {
  const details = await getSubscriptionDetails()
  if (!details?.canManage) notFound()
  const params = await searchParams
  return <main className="mx-auto max-w-lg space-y-5 p-6">
    <Link href="/employer/pricing" className="underline">Plan and usage</Link>
    <h1 className="text-2xl font-semibold">{details.orgName}</h1>
    <p>{details.slug} · {details.status} · Revision {details.revision}</p>
    {params.updated && <p role="status">Subscription updated.</p>}
    {params.error && <p role="alert">Change declined. Check the current revision and expiry.</p>}
    <form method="post" action="/employer/subscriptions/change" className="grid gap-4 rounded-lg border p-5">
      <input type="hidden" name="organizationId" value={details.orgId} />
      <input type="hidden" name="revision" value={details.revision} />
      <label>New plan
        <select className="mt-2 block w-full rounded border p-2" name="plan" required defaultValue="">
          <option value="" disabled>Choose a change</option>
          <option value="free_org">Free · No published vacancies</option>
          <option value="enterprise">Enterprise · 15 published, unlimited featured</option>
          <option value="suspend">Suspend listing entitlements</option>
        </select>
      </label>
      <label>Expiry in Kampala time (optional)
        <input className="mt-2 block w-full rounded border p-2" type="datetime-local" name="expiry" />
      </label>
      <p className="text-sm">Leave expiry blank for an open term or suspension. Changes apply immediately and do not collect payment or remove existing vacancies.</p>
      <Button>Apply subscription change</Button>
    </form>
  </main>
}
