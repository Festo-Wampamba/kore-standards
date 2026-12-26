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
  const action = "/auth/trial/switch"
  return <main className="mx-auto max-w-xl space-y-6 px-5 py-12">
    <header className="space-y-2">
      <p className="text-sm text-muted-foreground">KORE Standards · Uganda pilot</p>
      <h1 className="text-3xl font-semibold">Choose how to continue</h1>
      <p className="text-sm">Signed in as {session.name} using ZITADEL</p>
    </header>
    {(await searchParams).error && <p role="alert">Unable to change accounts. Check the organization name or your membership and try again.</p>}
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
    <form method="post" action="/auth/trial/logout"><Button variant="outline">Sign out</Button></form>
  </main>
}
