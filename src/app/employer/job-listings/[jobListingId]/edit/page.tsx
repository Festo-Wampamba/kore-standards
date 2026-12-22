import { employerListing } from "@/app/employer/_routing"
import { Card, CardContent } from "@/components/ui/card"
import { redirect } from "next/navigation"
import { Suspense } from "react"
import { JobListingForm } from "@/features/jobListings/components/jobListingForm"
import { getCurrentOrganization } from "@/services/clerk/lib/getCurrentAuth"

type Props = {
  params: Promise<{ jobListingId: string }>
}

export default function EditJobListingPage(props: Props) {
  return (
    <div className="max-w-5xl mx-auto p-4">
      <h1 className="text-2xl font-bold mb-2">Edit Job Listing</h1>
      <Card>
        <CardContent>
          <Suspense fallback={<div>Loading...</div>}>
            <SuspendedPage {...props} />
          </Suspense>
        </CardContent>
      </Card>
    </div>
  )
}

async function SuspendedPage({ params }: Props) {
  const { jobListingId } = await params
  const { orgId } = await getCurrentOrganization()

  if (orgId == null) redirect("/organization/select")

  const jobListing = await employerListing(jobListingId, orgId)
  if (jobListing == null) return redirect("/employer")

  return <>
    {(jobListing.approvedAt || jobListing.reviewToken) && <p className="mb-5 rounded-lg border p-3 text-sm">
      Saving changes returns this vacancy to draft and requires another KORE review.
      If it already has applications, create a new vacancy instead.
    </p>}
    <JobListingForm jobListing={jobListing} />
  </>
}
