import { JobListingItems } from "./_shared/JobListingItems"

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>
}) {
  return (
    <div className="m-4">
      <nav className="mb-4 flex flex-wrap gap-4 text-sm underline underline-offset-4">
        <a href="/lite">Low-data job board</a>
        <a href="/privacy">How KORE uses your data</a>
      </nav>
      <JobListingItems searchParams={searchParams} />
    </div>
  )
}
