import { Suspense } from "react"
import { notFound } from "next/navigation"
import Link from "next/link"
import { Textarea } from "@/components/ui/textarea"
import { Button } from "@/components/ui/button"
import { JobListingBadges } from "@/features/jobListings/components/JobListingBadges"
import { actor, independent, reviewerIds } from "@/features/recruitment/access"
import { reviewQueue } from "@/features/recruitment/workflow"
import { ReviewForm } from "@/features/recruitment/ReviewForm"
import { Applicants } from "@/features/recruitment/Applicants"

export default function ReviewPage() {
  return <Suspense fallback={<p>Loading reviews…</p>}><Queue /></Suspense>
}

async function Queue() {
  const a = await actor()
  if (!a || !(a.verifier || a.reviewer)) notFound()
  const rows = await reviewQueue(a)
  const reviewers = reviewerIds()
  return <main className="mx-auto max-w-4xl space-y-6 p-5 md:p-10">
    <Link className="text-sm underline" href="/">Job board</Link>
    <h1 className="text-2xl font-semibold">KORE review desk</h1>
    {rows.length === 0 && <p>No vacancies waiting for you.</p>}
    {rows.map(async ({ job, employer }) => {
      if (!(await independent(job.organizationId, a.userId))) {
        return <p key={job.id}>Review unavailable until KORE can confirm reviewer independence.</p>
      }
      return <section key={job.id} className="space-y-4 rounded-xl border p-5">
        <p className="text-muted-foreground text-sm">{employer}</p>
        <h2 className="text-xl font-semibold">{job.title}</h2>
        <JobListingBadges jobListing={job} />
        <details><summary className="cursor-pointer">Vacancy description</summary>
          <p className="mt-3 whitespace-pre-wrap break-words">{job.description}</p>
        </details>
        {job.reviewToken && a.verifier && <>
          <h3 className="font-medium">Employer verification request</h3>
          <p className="whitespace-pre-wrap break-words">{job.reviewRequest}</p>
          <ReviewForm id={job.id}>
            <input type="hidden" name="token" value={job.reviewToken} />
            <label className="w-full text-sm">Document checks and feedback for the employer
              <Textarea name="note" minLength={10} maxLength={1500} required />
            </label>
            <select className="rounded-md border bg-background p-2" name="reviewer" aria-label="Assign KORE reviewer">
              <option value="">Choose reviewer</option>
              {reviewers.map(id => <option key={id} value={id}>{id}</option>)}
            </select>
            <Button name="action" value="approve" disabled={!reviewers.length}>Verify employer and approve vacancy</Button>
            <Button name="action" value="return" variant="outline">Request changes</Button>
          </ReviewForm>
        </>}
        {job.reviewerId === a.userId && a.reviewer && <Applicants a={a} id={job.id} scope="review" />}
      </section>
    })}
  </main>
}
