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
  const failed = (await searchParams).trial === "failed"
  return <main className="flex max-h-screen flex-col items-center gap-4 overflow-y-auto px-3 py-6">
    <div className="w-full max-w-sm space-y-2 rounded-xl border p-4">
      <p className="text-sm font-semibold">Uganda pilot · Approved testers</p>
      {failed && <p role="alert" className="text-sm">Trial sign-in did not finish. Use a linked test account or continue with Clerk below.</p>}
      <Button asChild variant="outline" className="w-full">
        <a href="/auth/trial/start">Continue with ZITADEL</a>
      </Button>
      <p className="text-xs text-muted-foreground">Google or GitHub · Separate test profile</p>
    </div>
    <SignIn />
  </main>
}
