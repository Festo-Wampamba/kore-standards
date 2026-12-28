import { sql } from "drizzle-orm"
import type { db } from "@/drizzle/db"
import { HiringEventTable as events } from "@/drizzle/schema"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

// A booking holds 30 minutes for both the recruiter and the candidate.
// Serialize across applications in a stable order, including simultaneous requests.
export async function bookingConflict(tx: Tx, recruiter: string, candidate: string, job: string, time: Date) {
  for (const person of [recruiter, candidate].sort()) {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"kore-booking:" + person}, 0))`)
  }
  const start = new Date(time.getTime() - 30 * 60_000).toISOString()
  const end = new Date(time.getTime() + 30 * 60_000).toISOString()
  const result = await tx.execute(sql`
    select 1 from ${events} as slot
    where slot.kind = 'schedule'
      and slot."scheduledAt" > ${start}::timestamptz and slot."scheduledAt" < ${end}::timestamptz
      and (slot."actorId" in (${recruiter}, ${candidate}) or slot."userId" in (${recruiter}, ${candidate}))
      and not (slot."jobListingId" = ${job} and slot."userId" = ${candidate})
      and not exists (
        select 1 from ${events} as later
        where later."jobListingId" = slot."jobListingId" and later."userId" = slot."userId"
          and later.version > slot.version
          and later.kind in ('schedule', 'cancel', 'interviewed', 'denied', 'hired')
      )
    limit 1`)
  return result.rows.length > 0
}
