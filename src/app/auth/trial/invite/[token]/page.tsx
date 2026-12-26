import { AcceptButton } from "./AcceptButton"
import { Suspense } from "react"
import Link from "next/link"
import { getTrialSession } from "@/services/identity/session"
import { invitationPreview } from "@/services/identity/invitations"

type Props = {
  params: Promise<{ token: string }>
  searchParams: Promise<{ error?: string }>
}

export default function Page(props: Props) {
  return <Suspense><Invitation {...props} /></Suspense>
}

async function Invitation({ params, searchParams }: Props) {
  const { token } = await params
  const invitation = await invitationPreview(token).catch(() => null)
  const query = await searchParams

  if (!invitation) return <main className="mx-auto max-w-xl space-y-4 px-5 py-12">
    <h1 className="text-3xl font-semibold">Invitation unavailable</h1>
    <p className="text-sm text-muted-foreground">This invitation is invalid, expired, revoked, or has already been used.</p>
    <Link className="text-sm underline underline-offset-4" href="/sign-in">Sign in to KORE Standards</Link>
  </main>

  const session = await getTrialSession()
  return <main className="mx-auto max-w-xl space-y-6 px-5 py-12">
    <header className="space-y-2">
      <p className="text-sm text-muted-foreground">KORE Standards · organization invitation</p>
      <h1 className="text-3xl font-semibold">Join {invitation.organizationName}</h1>
      <p className="text-sm">This link grants the <strong>{invitation.role}</strong> role and expires {invitation.expiresAt.toISOString()}.</p>
    </header>
    {query.error && <p className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm" role="alert">This invitation could not be accepted. Sign in with the verified email address it was sent to, then try the link again.</p>}
    {session ? <form method="post" action="/auth/trial/invite/accept" className="space-y-3">
      <input type="hidden" name="digest" value={token} />
      <p className="text-sm text-muted-foreground">You are signed in as {session.name}. KORE will verify your account email before adding this membership.</p>
      <AcceptButton />
    </form> : <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Sign in with the verified email address this link was created for, then return to this link to accept it.</p>
      <Link className="inline-flex h-9 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground" href="/sign-in">Sign in</Link>
    </div>}
    <p className="text-xs text-muted-foreground">Only the intended verified account can use this one-use link. Do not forward it publicly.</p>
  </main>
}
