import { registrationEnabled } from "@/services/identity/policy"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { Button } from "@/components/ui/button"
import { getTrialSession, trialEnabled } from "@/services/identity/session"
import { SignIn } from "@clerk/nextjs"
import { redirect } from "next/navigation"
import { Suspense } from "react"

type Props = { searchParams: Promise<{ trial?: string }> }

export default function Page(props: Props) {
  return <Suspense fallback={<LoadingSpinner />}><SignInOptions {...props} /></Suspense>
}

async function SignInOptions({ searchParams }: Props) {
  if (await getTrialSession()) redirect("/auth/trial/organizations")
  if (!trialEnabled()) return <SignIn />
  const open = registrationEnabled()
  const { trial } = await searchParams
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
