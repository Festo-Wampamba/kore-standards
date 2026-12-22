import { SummaryPanel } from "@/features/matching/SummaryPanel"
import { currentSummary } from "@/features/matching/summary"
import { Suspense } from "react"
import { LoadingSpinner } from "@/components/LoadingSpinner"
import { getResumeStatus } from "@/features/users/db/resumeStatus"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { ResumeUpload } from "@/features/users/components/ResumeUpload"
import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import Link from "next/link"
import { redirect } from "next/navigation"
import { z } from "zod"

type ResumePageProps = {
  searchParams: Promise<Record<string, string | string[]>>
}

export default function ResumePage(props: ResumePageProps) {
  return <Suspense fallback={<LoadingSpinner />}><ResumeSettings {...props} /></Suspense>
}

async function ResumeSettings({ searchParams }: ResumePageProps) {
  const { userId } = await getCurrentUser()
  if (userId == null) redirect("/sign-in")

  const [resume, profile] = await Promise.all([getResumeStatus(userId), currentSummary(userId)])
  const resolvedSearchParams = await searchParams
  const rawListingId = resolvedSearchParams.jobListingId
  const listingId = Array.isArray(rawListingId) ? rawListingId[0] : rawListingId
  const returnTo = listingId != null && z.uuid().safeParse(listingId).success
    ? `/job-listings/${listingId}`
    : undefined

  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 p-5 md:p-10">
      <Card>
        <CardHeader>
          <CardTitle>Résumé</CardTitle>
          <CardDescription>
            Upload a PDF résumé to use when applying for jobs. You can replace it at any time.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {resume != null ? (
            <div className="space-y-2 rounded-md border bg-muted/30 p-4">
              <p className="font-medium">Current résumé uploaded</p>
              <p className="text-sm text-muted-foreground">
                Last updated {resume.updatedAt.toLocaleDateString("en-UG", { timeZone: "Africa/Kampala" })}
              </p>
              <Button variant="outline" asChild>
                <a href="/api/resume">Download current résumé</a>
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              You do not have a résumé uploaded yet.
            </p>
          )}

          {profile && <SummaryPanel key={profile.key} summary={profile.summary} state={profile.state} />}
          <p className="text-sm text-muted-foreground">KORE processes your PDF locally for private job suggestions. Your summary does not change your application rating.</p>
          <ResumeUpload hasResume={resume != null} returnTo={returnTo} />

          {returnTo != null && (
            <Button variant="link" className="px-0" asChild>
              <Link href={returnTo}>Return to this application</Link>
            </Button>
          )}
        </CardContent>
      </Card>
    </main>
  )
}
