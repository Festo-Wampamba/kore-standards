import { LinkButton } from "./LinkButton"
import { SignOutButton } from "@clerk/nextjs"
import { clerkProof } from "@/services/identity/clerkProof"
import { auth } from "@clerk/nextjs/server"
import { Suspense } from "react"
import { redirect } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { issuer, linkingEnabled, trialEnabled } from "@/services/identity/policy"
import { getTrialSession } from "@/services/identity/session"
import { isLinked } from "@/services/identity/link"

const notices = {
  failed: "No account was linked. Check both verified addresses and use a fresh ZITADEL login with two factors.",
  linked: "Your sign-ins are linked. Open KORE in a private window and choose Continue with ZITADEL to use your linked account.",
  removed: "The link was removed and all KORE sessions using it were revoked.",
}
type Props = { searchParams: Promise<{ notice?: string }> }

export default function Page(props: Props) {
  return <Suspense><Security {...props} /></Suspense>
}

async function Security({ searchParams }: Props) {
  const trial = await getTrialSession()
  if (!trialEnabled()) redirect("/")
  const { userId } = await auth()
  if (!trial && !userId) redirect("/sign-in")
  const linked = userId && !trial && await isLinked(userId)
  const needsSignIn = !trial && (linked || linkingEnabled()) && !await clerkProof(2)
  const { notice } = await searchParams
  return <main className="mx-auto max-w-xl space-y-5 px-5 py-12">
    <p className="text-sm text-muted-foreground">KORE Standards · Uganda pilot</p>
    <h1 className="text-3xl font-semibold">Account security</h1>
    {notice && Object.hasOwn(notices, notice) && <p role="status">{notices[notice as keyof typeof notices]}</p>}
    <section className="space-y-3 rounded-xl border p-5">
      <h2 className="text-xl font-medium">Two-step verification</h2>
      <p>Open your ZITADEL profile, choose security settings and add an authenticator app. Scan the QR code in your app and enter the six-digit code there.</p>
      <Button variant="outline" asChild><a href={issuer + "/ui/console/"}>Manage ZITADEL security</a></Button>
    </section>
    {trial && <form action="/auth/trial/logout?all=1" method="post" className="space-y-3 rounded-xl border p-5">
      <h2 className="text-xl font-medium">KORE sessions</h2>
      <p>End all KORE sessions started with this ZITADEL account on every device. Clerk stays signed in. Other apps may still be signed in to ZITADEL.</p>
      <Button type="submit" variant="outline">End all KORE trial sessions</Button>
    </form>}
    {trial ? <p>Signed in as {trial.name}. Use Clerk to manage a link to an existing KORE account.</p>
      : (linked || linkingEnabled()) && <form method="post" action="/auth/trial/link" className="space-y-3 rounded-xl border p-5">
        <h2 className="text-xl font-medium">Your Clerk account</h2>
        <p>{linked ? "Disconnecting ends linked KORE sessions. Your Clerk account and applications stay intact." :
          "Linking gives the verified ZITADEL account access to your existing KORE profile, CV, applications and employer organizations with your current KORE permissions. Use the same verified email and two-step verification. KORE manages migrated teams and plan limits."}</p>
        {needsSignIn ? <>
          <p role="status">{linked ? "Only sign back into Clerk if you want to disconnect ZITADEL." : "To link your accounts, sign back into Clerk with the same verified email."}</p>
          <SignOutButton redirectUrl="/sign-in?trial=link">
            <Button type="button">Sign out and sign back in with Clerk</Button>
          </SignOutButton>
        </> : <>
          {!linked && <p>Enter the same email in the ZITADEL login field, then use your password and authenticator. Finish within five minutes of signing in to Clerk.</p>}
          <LinkButton linked={!!linked} />
        </>}
      </form>}
    <Link className="underline" href={trial ? "/auth/trial/organizations" : "/"}>Back to KORE</Link>
  </main>
}
