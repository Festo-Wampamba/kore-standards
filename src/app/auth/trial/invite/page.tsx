import { Suspense } from "react"
import Link from "next/link"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { getTrialSession } from "@/services/identity/session"
import {
  invitationRoles,
  listOrganizationMembers,
  listPendingInvitations,
} from "@/services/identity/invitations"
import { sessionCookie } from "@/services/identity/policy"

function date(value: Date): string {
  return value.toLocaleString("en-UG", { timeZone: "Africa/Kampala", dateStyle: "medium", timeStyle: "short" }) + " EAT"
}

type Props = {
  searchParams: Promise<{ error?: string; updated?: string }>
}

export default function Page(props: Props) {
  return <Suspense><Manage {...props} /></Suspense>
}

async function Manage({ searchParams }: Props) {
  const session = await getTrialSession()
  if (!session) redirect("/sign-in")
  if (!session.orgId || session.role !== "owner") redirect("/auth/trial/organizations?error=1")

  const token = (await cookies()).get(sessionCookie)?.value
  if (!token) redirect("/auth/trial/organizations?error=1")
  const [members, pending] = await Promise.all([
    listOrganizationMembers(token),
    listPendingInvitations(token),
  ])
  const params = await searchParams

  return <main className="mx-auto max-w-3xl space-y-8 px-5 py-12">
    <header className="space-y-2">
      <p className="text-sm text-muted-foreground">KORE Standards · organization settings</p>
      <h1 className="text-3xl font-semibold">Manage {session.orgName}</h1>
      <p className="text-sm text-muted-foreground">Owners manage team access and vacancies. Reviewers rate applicants and update recruitment stages. Share the one-use link privately. It expires after 24 hours.</p>
    </header>

    {params.error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" role="alert">That change could not be completed. The organization or membership may have changed.</p>}
    {params.updated && <p className="rounded-md border p-3 text-sm" role="status">Organization membership updated.</p>}

    <section className="space-y-4 rounded-lg border p-5">
      <div>
        <h2 className="text-xl font-medium">Create an invitation link</h2>
        <p className="mt-1 text-sm text-muted-foreground">The link expires in 24 hours and can be used once by the verified email address below.</p>
      </div>
      <form method="post" action="/auth/trial/invite/manage" className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto] sm:items-end">
        <input type="hidden" name="action" value="invite" />
        <label className="space-y-1 text-sm font-medium" htmlFor="invite-email">
          Verified email
          <Input id="invite-email" name="email" type="email" required maxLength={320} autoComplete="off" placeholder="reviewer@example.com" />
        </label>
        <label className="space-y-1 text-sm font-medium" htmlFor="invite-role">
          Role
          <select id="invite-role" name="role" defaultValue="reviewer" className="border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm">
            {invitationRoles.map(role => <option key={role} value={role}>{role[0].toUpperCase() + role.slice(1)}</option>)}
          </select>
        </label>
        <Button type="submit">Create link</Button>
      </form>
    </section>

    <section className="space-y-3">
      <h2 className="text-xl font-medium">Members</h2>
      <div className="space-y-3">
        {members.map(member => <article key={member.userId} className="grid gap-3 rounded-lg border p-4 sm:grid-cols-[minmax(0,1fr)_9rem_auto] sm:items-center">
          <div className="min-w-0">
            <p className="truncate font-medium">{member.name}</p>
            <p className="truncate text-sm text-muted-foreground">{member.email}</p>
            <p className="text-xs text-muted-foreground">Joined {date(member.createdAt)}</p>
          </div>
          <form method="post" action="/auth/trial/invite/manage" className="flex gap-2">
            <input type="hidden" name="action" value="role" />
            <input type="hidden" name="userId" value={member.userId} />
            <select name="role" defaultValue={member.role} aria-label={`Role for ${member.name}`} className="border-input h-9 w-full rounded-md border bg-transparent px-3 text-sm">
              {invitationRoles.map(role => <option key={role} value={role}>{role[0].toUpperCase() + role.slice(1)}</option>)}
            </select>
            <Button type="submit" variant="outline">Save</Button>
          </form>
          <form method="post" action="/auth/trial/invite/manage">
            <input type="hidden" name="action" value="remove" />
            <input type="hidden" name="userId" value={member.userId} />
            <Button type="submit" variant="destructive">Remove</Button>
          </form>
        </article>)}
      </div>
    </section>

    <section className="space-y-3">
      <h2 className="text-xl font-medium">Pending links</h2>
      {pending.length === 0 ? <p className="text-sm text-muted-foreground">No active invitation links.</p> : <div className="space-y-3">
        {pending.map(invitation => <article key={invitation.tokenHash} className="flex flex-wrap items-center gap-3 rounded-lg border p-4">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{invitation.email}</p>
            <p className="text-sm text-muted-foreground">{invitation.role} · expires {date(invitation.expiresAt)}</p>
          </div>
          <form method="post" action="/auth/trial/invite/manage">
            <input type="hidden" name="action" value="revoke-invitation" />
            <input type="hidden" name="tokenHash" value={invitation.tokenHash} />
            <Button type="submit" variant="outline">Revoke link</Button>
          </form>
        </article>)}
      </div>}
    </section>

    <Link className="text-sm underline underline-offset-4" href="/auth/trial/organizations">Back to organizations</Link>
  </main>
}
