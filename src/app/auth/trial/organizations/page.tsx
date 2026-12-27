import Link from "next/link"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import { Building2, UserRound } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getTrialSession } from "@/services/identity/session"
import { organizations } from "@/services/identity/store"

export default function Page({ searchParams }: PageProps<"/auth/trial/organizations">) {
  return <Suspense><Chooser searchParams={searchParams} /></Suspense>
}

async function Chooser({ searchParams }: Pick<PageProps<"/auth/trial/organizations">, "searchParams">) {
  const session = await getTrialSession()
  if (!session) redirect("/sign-in")
  const orgs = await organizations(session.userId)
  const clerkOrganization = session.orgId?.startsWith("org_") === true
  const action = "/auth/trial/switch"
  const params = await searchParams
  return <main className="mx-auto max-w-xl space-y-6 px-5 py-12">
    <header className="space-y-2">
      <p className="text-sm text-muted-foreground">KORE Standards · Uganda pilot</p>
      <h1 className="text-3xl font-semibold">Choose how to continue</h1>
      <p className="text-sm">Signed in as {session.name} using ZITADEL</p>
    </header>
    {params.error && <p role="alert">Unable to change accounts. Check the organization name or your membership and try again.</p>}
    {params.invited && <p role="status">Invitation accepted. You are now a member of the organization.</p>}
    <form method="post" action={action}>
      <Button className="w-full justify-start" name="action" value="personal"><UserRound />Continue as an applicant</Button>
    </form>
    <section className="space-y-3 border-t pt-5">
      <h2 className="text-xl font-medium">Employer organizations</h2>
      {orgs.map(org => <form key={org.id} method="post" action={action}>
        <input type="hidden" name="organization" value={org.id} />
        <Button className="w-full justify-start" variant="outline" name="action" value="switch">
          <Building2 /><span className="truncate">{org.name}</span>
          <span className="ml-auto text-xs">{org.role}{org.id === session.orgId && " · active"}</span>
        </Button>
      </form>)}
      <form method="post" action={action} className="space-y-3 rounded-lg border p-4">
        <label className="text-sm font-medium" htmlFor="org">New organization name</label>
        <Input id="org" name="name" required minLength={2} maxLength={100} placeholder="e.g. Kampala Skills Collective" />
        <p className="text-sm text-muted-foreground">New employers start unverified. Vacancies still require KORE review.</p>
        <Button name="action" value="create">Create organization</Button>
      </form>
    </section>
    <section className="space-y-2 border-t pt-5" aria-label="Trial account settings">
      <h2 className="text-xl font-medium">Account and organization settings</h2>
      <Link className="text-sm underline underline-offset-4" href="/auth/trial/security">Security and account settings</Link>
      {clerkOrganization && <p className="text-sm text-muted-foreground">
        Membership and permissions for this synchronized employer organization are managed by Clerk.
      </p>}
      {session.orgId && !clerkOrganization && session.role === "owner" && <p>
        <Link className="text-sm underline underline-offset-4" href="/auth/trial/invite">Manage members and invitations</Link>
      </p>}
    </section>
    <form method="post" action="/auth/trial/logout"><Button variant="outline">Sign out</Button></form>
  </main>
}
