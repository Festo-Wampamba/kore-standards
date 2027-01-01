import { sql } from "drizzle-orm"
import { db } from "@/drizzle/db"
import type { Actor } from "./access"

export type AnalyticsDays = 30 | 90 | 365 | null

export type AnalyticsCounts = {
  introduced: number
  scheduled: number
  confirmed: number
  interviewed: number
  hired: number
  declined: number
  open: number
  medianDays: number | null
}

export type AnalyticsVacancy = AnalyticsCounts & {
  jobId: string
  title: string
}

export type Analytics = {
  totals: AnalyticsCounts
  vacancies: AnalyticsVacancy[]
}

type AnalyticsDbRow = {
  job_id: string | null
  title: string | null
  introduced: number | string
  scheduled: number | string
  confirmed: number | string
  interviewed: number | string
  hired: number | string
  declined: number | string
  open: number | string
  median_days: number | string | null
}

const emptyCounts: AnalyticsCounts = {
  introduced: 0,
  scheduled: 0,
  confirmed: 0,
  interviewed: 0,
  hired: 0,
  declined: 0,
  open: 0,
  medianDays: null,
}

const count = (value: number | string | null | undefined) => Number(value ?? 0)

function counts(row: AnalyticsDbRow): AnalyticsCounts {
  return {
    introduced: count(row.introduced),
    scheduled: count(row.scheduled),
    confirmed: count(row.confirmed),
    interviewed: count(row.interviewed),
    hired: count(row.hired),
    declined: count(row.declined),
    open: count(row.open),
    medianDays: row.median_days == null ? null : Number(row.median_days),
  }
}

/**
 * Return aggregate hiring-funnel counts for one employer organization.
 *
 * The query first narrows applications to the actor's verified, approved and
 * non-draft vacancies. It then collapses the append-only event timeline to one
 * row per application before aggregating, so reschedules and repeated events
 * cannot inflate a candidate or a vacancy count. No candidate identity or
 * application content is selected or returned.
 */
export async function loadAnalytics(a: Actor, days: AnalyticsDays): Promise<Analytics | null> {
  if (!a.orgId || (!a.stage && !a.rate)) return null

  const cohortWindow = days === null
    ? sql`true`
    : sql`a."introducedAt" >= now() - (${days}::int * interval '1 day')`

  const result = await db.execute<AnalyticsDbRow>(sql`
    WITH cohort AS (
      SELECT
        a."jobListingId" AS job_id,
        a."userId" AS user_id,
        a."createdAt" AS application_at,
        a.stage,
        j.title
      FROM "job_listing_applications" AS a
      INNER JOIN "job_listings" AS j
        ON j.id = a."jobListingId"
      INNER JOIN "organizations" AS o
        ON o.id = j."organizationId"
      WHERE j."organizationId" = ${a.orgId}
        AND o."verifiedAt" IS NOT NULL
        AND j."approvedAt" IS NOT NULL
        AND j.status <> 'draft'
        AND a."userId" <> ${a.userId}
        AND a."introducedAt" IS NOT NULL
        AND a."introducedAt" <= now()
        AND ${cohortWindow}
    ),
    event_flags AS (
      SELECT
        c.job_id,
        c.user_id,
        c.title,
        c.application_at,
        c.stage,
        bool_or(e.kind IN ('schedule', 'candidate_confirmed', 'candidate_change_requested')) AS had_schedule,
        bool_or(e.kind = 'candidate_confirmed') AS had_confirmation,
        bool_or(e.kind = 'interviewed') AS had_interview,
        bool_or(e.kind = 'hired') AS had_hire,
        bool_or(e.kind = 'denied') AS had_decline,
        min(e."createdAt") FILTER (WHERE e.kind = 'hired') AS hire_at
      FROM cohort AS c
      LEFT JOIN "hiring_events" AS e
        ON e."jobListingId" = c.job_id
       AND e."userId" = c.user_id
      GROUP BY c.job_id, c.user_id, c.title, c.application_at, c.stage
    ),
    classified AS (
      SELECT
        job_id,
        title,
        application_at,
        hire_at,
        (
          coalesce(had_schedule, false)
          OR coalesce(had_confirmation, false)
          OR coalesce(had_interview, false)
          OR stage IN ('interviewed', 'hired')
        ) AS scheduled,
        coalesce(had_confirmation, false) AS confirmed,
        (
          coalesce(had_interview, false)
          OR stage IN ('interviewed', 'hired')
        ) AS interviewed,
        (
          coalesce(had_hire, false)
          OR stage = 'hired'
        ) AS hired,
        (
          coalesce(had_decline, false)
          OR stage = 'denied'
        ) AS declined
      FROM event_flags
    )
    SELECT
      job_id,
      title,
      count(*)::int AS introduced,
      count(*) FILTER (WHERE scheduled)::int AS scheduled,
      count(*) FILTER (WHERE confirmed)::int AS confirmed,
      count(*) FILTER (WHERE interviewed)::int AS interviewed,
      count(*) FILTER (WHERE hired)::int AS hired,
      count(*) FILTER (WHERE declined)::int AS declined,
      count(*) FILTER (WHERE NOT hired AND NOT declined)::int AS open,
      percentile_cont(0.5) WITHIN GROUP (
        ORDER BY extract(epoch FROM (hire_at - application_at)) / 86400.0
      ) FILTER (WHERE hire_at IS NOT NULL) AS median_days
    FROM classified
    GROUP BY GROUPING SETS ((job_id, title), ())
    ORDER BY (job_id IS NULL), title, job_id
  `)

  const aggregate = result.rows.find(row => row.job_id === null)
  const vacancies = result.rows
    .filter((row): row is AnalyticsDbRow & { job_id: string; title: string } =>
      row.job_id !== null && row.title !== null)
    .map(row => ({
      jobId: row.job_id,
      title: row.title,
      ...counts(row),
    }))

  return {
    totals: aggregate ? counts(aggregate) : { ...emptyCounts },
    vacancies,
  }
}
