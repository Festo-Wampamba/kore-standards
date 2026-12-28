import { db } from "@/drizzle/db"
import { JobListingApplicationTable as applications, JobListingTable as jobs, OrganizationTable as employers } from "@/drizzle/schema"
import { publicVacancy } from "@/features/recruitment/visibility"
import { and, desc, eq, notExists, sql } from "drizzle-orm"
import { currentSummary } from "./summary"
import { embed, cosine } from "./embeddings"
import { rankJobs, type MatchJob } from "./rank"
import { z } from "zod"

export const searchInput = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("search"), query: z.string().trim().min(2).max(600) }),
  z.strictObject({ mode: z.literal("resume") }),
])

// Cache public vacancy vectors only. Never cache a person's query, résumé or results.
const vectors = new Map<string, number[]>()
async function similarity(query: string, listings: MatchJob[]) {
  const queryVectors = await embed([query])
  if (!queryVectors) return
  const texts = listings.map(job => [job.title, job.city, job.district,
    job.locationRequirement, job.experienceLevel, job.type, job.description].filter(Boolean).join(". ").slice(0, 1800))
  const missing = [...new Set(texts.filter(text => !vectors.has(text)))]
  const encoded = await embed(missing)
  if (!encoded) return
  missing.forEach((text, i) => vectors.set(text, encoded[i]))
  const result = new Map<string, number>()
  listings.forEach((job, i) => {
    const vector = vectors.get(texts[i])
    if (vector) result.set(job.id, cosine(queryVectors[0], vector))
  })
  while (vectors.size > 512) vectors.delete(vectors.keys().next().value!)
  return result
}

export async function findMatches(userId: string, input: z.infer<typeof searchInput>) {
  const profile = input.mode === "resume"
  const query = profile ? (await currentSummary(userId))?.summary : input.query
  if (!query?.trim()) return null
  const listings = await db.select({
    id: jobs.id, title: jobs.title, employer: employers.name, city: jobs.city, district: jobs.district,
    description: sql<string>`left(${jobs.description}, 4000)`, wage: jobs.wage, wageInterval: jobs.wageInterval,
    experienceLevel: jobs.experienceLevel, type: jobs.type, locationRequirement: jobs.locationRequirement,
    isFeatured: jobs.isFeatured,
  }).from(jobs).innerJoin(employers, eq(employers.id, jobs.organizationId))
    .where(and(publicVacancy(), profile ? notExists(db.select({ id: applications.jobListingId })
      .from(applications).where(and(eq(applications.userId, userId), eq(applications.jobListingId, jobs.id)))) : undefined))
    .orderBy(desc(jobs.postedAt), jobs.id)
  const byId = new Map(listings.map(job => [job.id, job]))
  // Bound CPU use on larger boards, keeping keyword matches and recently posted roles.
  const baseline = rankJobs(query, listings, undefined, profile)
  const pool = [...new Set([...baseline.map(row => row.id), ...byId.keys()])]
    .slice(0, 80).map(id => byId.get(id)!)
  const similarities = await similarity(query, pool)
  const ranked = similarities ? rankJobs(query, listings, similarities, profile) : baseline
  const matches = ranked.slice(0, 12).map(({ id, reasons, score, explanation }) => {
    const { title, employer, city, district, wage, wageInterval, experienceLevel, type, locationRequirement, isFeatured } = byId.get(id)!
    const job = { id, title, employer, city, district, wage, wageInterval, experienceLevel, type, locationRequirement, isFeatured }
    return { job, reasons, score, explanation }
  })
  return { matches, semantic: !!similarities, profile }
}

export type SearchResult = NonNullable<Awaited<ReturnType<typeof findMatches>>>
