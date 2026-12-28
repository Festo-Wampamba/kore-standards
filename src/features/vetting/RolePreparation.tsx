import Link from "next/link"
import { currentSummary } from "../matching/summary"
import { getCurrentUser } from "@/services/clerk/lib/getCurrentAuth"
import { prepareForRole } from "./skills"

// Outside the public listing cache. Only the current applicant's summary is compared.
export async function RolePreparation({ role, jobId }: { role: string; jobId: string }) {
  const { userId } = await getCurrentUser()
  if (!userId) return null
  const profile = await currentSummary(userId)
  if (!profile?.summary) return null
  const { shared, explore, practice } = prepareForRole(role, profile.summary)
  if (!practice.length) return null
  return <details className="my-4 rounded-xl border bg-card p-4 text-sm">
    <summary className="cursor-pointer font-medium">Prepare for this role · Private CV comparison</summary>
    <div className="mt-4 space-y-4">
      {shared.length > 0 && <p><strong>In the vacancy and your CV summary</strong><br />{shared.join(" · ")}</p>}
      {explore.length > 0 && <p><strong>In the vacancy only</strong><br />{explore.join(" · ")}</p>}
      <p className="text-muted-foreground">This compares selected phrases. A summary can miss experience.
        Only you see this comparison. It has no effect on your application.</p>
      <h3 className="font-semibold">Practice before your interview</h3>
      <ul className="space-y-3">{practice.map(({ skill, prompt }) =>
        <li key={skill} className="border-l-2 border-primary/50 pl-3">
          <strong>{skill}</strong><p>{prompt}</p>
        </li>)}</ul>
      <Link className="inline-block underline" href={`/user-settings/resume?jobListingId=${jobId}`}>Review my CV summary</Link>
    </div>
  </details>
}
