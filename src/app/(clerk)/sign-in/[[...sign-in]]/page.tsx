import Link from "next/link"
import { registrationEnabled, staging } from "@/services/identity/policy"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Button } from "@/components/ui/button"
import { getTrialSession, trialEnabled } from "@/services/identity/session"
import { adminIdentity } from "@/features/admin/dashboard"
import { auth } from "@clerk/nextjs/server"
import { SignIn, SignOutButton } from "@clerk/nextjs"
import { redirect } from "next/navigation"
import { Suspense } from "react"

type Props = { searchParams: Promise<{ trial?: string }> }

export default function Page(props: Props) {
  return <Suspense fallback={<LoadingSpinner />}><SignInOptions {...props} /></Suspense>
}

async function SignInOptions({ searchParams }: Props) {
  if (!trialEnabled()) return <SignIn />
  const open = registrationEnabled()
  const { trial } = await searchParams
  if (trial === "admin" || trial === "switch") {
    const session = await getTrialSession()
    if (session && await adminIdentity()) redirect("/admin")
    const clerk = !session && (await auth()).userId
    return <main className="mx-auto max-w-md space-y-5 px-5 py-6">
      <p className="text-sm text-muted-foreground">KORE Standards · Uganda pilot</p>
      <h1 className="text-2xl font-semibold">{trial === "admin" ? "Administrator sign-in" : "Switch to ZITADEL"}</h1>
      {session ? <>
        <p>You are signed in through ZITADEL. This session does not have central administrator access.</p>
        <a className="underline" href="/auth/trial/organizations">Return to your workspace</a>
      </> : clerk ? <>
        <p>This window is using Clerk. To keep it signed in, open a new private window and paste the address below.</p>
        <code className="block break-all rounded-lg border p-3 text-sm select-all">{staging}/sign-in?trial={trial}</code>
        <SignOutButton redirectUrl="/auth/trial/start">
          <Button variant="outline">Sign out of Clerk and switch here</Button>
        </SignOutButton>
      </> : <>
        <p>Enter your ZITADEL email, password and authenticator code. Administrators will land on the KORE central dashboard.</p>
        <Button asChild><a href="/auth/trial/start">Continue with ZITADEL</a></Button>
      </>}
      <Link className="block text-sm underline" href="/">Back to the job board</Link>
    </main>
  }
  if (await getTrialSession()) redirect("/auth/trial/organizations")
  if (trial === "link") return <main className="mx-auto max-w-md space-y-4 px-4 py-6">
    <h1 className="text-xl font-semibold">Confirm your KORE account</h1>
    <p>Use the same Clerk account. After signing in, you’ll return to Account security.</p>
    <SignIn forceRedirectUrl="/auth/trial/security" />
  </main>
  const failed = trial === "failed"
  return <main className="flex max-h-screen flex-col items-center gap-4 overflow-y-auto px-3 py-6">
    <div className="w-full max-w-sm space-y-2 rounded-xl border p-4">
      <p className="text-sm font-semibold">Uganda pilot · {open ? "Applicants and employers" : "Approved testers"}</p>
      {failed && <p role="alert" className="text-sm">Trial sign-in did not finish. Check your verified email and security settings, or continue with Clerk below.</p>}
      <Button asChild variant="outline" className="w-full">
        <a href="/auth/trial/start">Continue with ZITADEL</a>
      </Button>
      {open ? <>
        <p className="text-sm">Create a verified account, then choose applicant or employer.</p>
        <div className="flex justify-between gap-3 text-sm underline">
          <a href="/auth/trial/start?intent=register">Create account</a>
          <a href="/auth/trial/start?intent=recover">Forgot password?</a>
        </div>
        <p className="text-xs text-muted-foreground">For recovery, enter your login name and choose Forgot password on the password screen.</p>
      </> : <p className="text-xs text-muted-foreground">Google, GitHub or a linked test account</p>}
    </div>
    <SignIn />
  </main>
}
