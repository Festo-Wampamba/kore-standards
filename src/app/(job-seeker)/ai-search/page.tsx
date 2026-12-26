import { Suspense } from "react"
import { auth } from "@/services/identity/session"
import { redirect } from "next/navigation"
import { currentSummary } from "@/features/matching/summary"
import { MatchForm } from "@/features/matching/MatchForm"
import { LoadingSpinner } from "@/components/LoadingSpinner"

export default function SearchPage() {
  return <main className="mx-auto w-full max-w-3xl space-y-6 p-5 md:p-10">
    <header className="space-y-2">
      <h1 className="text-2xl font-semibold tracking-tight">AI job search</h1>
      <p className="text-muted-foreground">Describe your skills and the work you want, or find roles using your private résumé summary.</p>
    </header>
    <Suspense fallback={<LoadingSpinner />}><Search /></Suspense>
  </main>
}

async function Search() {
  const { userId } = await auth()
  if (!userId) redirect("/sign-in")
  const resume = await currentSummary(userId)
  return <MatchForm ready={!!resume?.summary} />
}
