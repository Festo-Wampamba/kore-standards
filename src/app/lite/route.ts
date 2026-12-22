import { and, desc, eq, ilike, or } from "drizzle-orm"
import { z } from "zod"
import { db } from "@/drizzle/db"
import { JobListingTable as jobs, OrganizationTable as employers } from "@/drizzle/schema"
import { formatExperienceLevel, formatJobType, formatLocationRequirement, formatWage } from "@/features/jobListings/lib/formatters"
import { publicVacancy } from "@/features/recruitment/visibility"
import { escapeHtml as html, plainPage } from "@/features/operations/plain"
import { report } from "@/features/operations/monitor"

const pageSize = 10
const filters = z.object({
  q: z.string().trim().max(80).default(""),
  place: z.string().trim().max(80).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  job: z.uuid().optional(),
})
const contains = (value: string) => "%" + value.replace(/[\\%_]/g, "\\$&") + "%"

async function browse(params: URLSearchParams) {
  const parsed = filters.safeParse(Object.fromEntries(params))
  if (!parsed.success) return plainPage("Check your search", '<a href="/lite">Start a new search</a>', 400)
  const { q, place, page, job } = parsed.data
  function link(n: number, id?: string) {
    const query = new URLSearchParams({ q, place, page: String(n) })
    if (id) query.set("job",id)
    return "/lite?" + html(query.toString())
  }
  const roles = await db.select({
    id: jobs.id, title: jobs.title, employer: employers.name, city: jobs.city, district: jobs.district,
    location: jobs.locationRequirement, experience: jobs.experienceLevel, type: jobs.type,
    wage: jobs.wage, interval: jobs.wageInterval, ...(job ? {description:jobs.description} : {}),
  }).from(jobs).innerJoin(employers,eq(employers.id,jobs.organizationId))
    .where(and(publicVacancy(), job ? eq(jobs.id,job) : and(
      q ? or(ilike(jobs.title,contains(q)),ilike(employers.name,contains(q))) : undefined,
      place ? or(ilike(jobs.city,contains(place)),ilike(jobs.district,contains(place))) : undefined,
    )))
    .orderBy(desc(jobs.isFeatured),desc(jobs.postedAt),desc(jobs.id))
    .limit(job ? 1 : pageSize+1).offset(job ? 0 : (page-1)*pageSize)
  function summary(role: typeof roles[number]) {
    const pay = role.wage == null ? "" : formatWage(role.wage,role.interval ?? "")
    return "<p>" + html([role.employer,...new Set([role.city,role.district]),formatLocationRequirement(role.location),
      formatJobType(role.type), formatExperienceLevel(role.experience), pay].filter(Boolean).join(" · ")) + "</p>"
  }
  if (job) {
    const back = `<a href="${link(page)}">Back to results</a>`
    const role = roles[0]
    if (!role) return plainPage("Vacancy unavailable",back,404)
    return plainPage(role.title,`${summary(role)}<div class="description">${html(role.description ?? "")}</div>
      <p><a href="/job-listings/${role.id}">Open full listing to apply</a> · Sign-in required to apply</p>${back}`)
  }
  return plainPage("Jobs in Uganda",`
    <p>Low-data view · No images or scripts. Open the full listing to apply.</p>
    <form action="/lite" method="get">
      <label>Role or employer<input name="q" maxlength="80" value="${html(q)}"></label>
      <label>City or district<input name="place" maxlength="80" value="${html(place)}"></label>
      <button>Search</button>
    </form>
    ${roles.slice(0,pageSize).map(role=>`<article><h2><a href="${link(page,role.id)}">${html(role.title)}</a></h2>${summary(role)}</article>`).join("") || '<p>No matching vacancies. <a href="/lite">Clear filters</a></p>'}
    <nav aria-label="Results pages">${page>1?`<a href="${link(page-1)}">Previous</a>`:""}Page ${page}
    ${roles.length>pageSize && page<10000 ? `<a href="${link(page+1)}">Next</a>`:""}</nav>`)
}

export async function GET(request: Request) {
  const start = performance.now()
  try {
    const response = await browse(new URL(request.url).searchParams)
    const ms = performance.now()-start
    response.headers.set("Server-Timing", "board;dur="+Math.round(ms))
    if (ms > 1000) report("slow_board",ms)
    return response
  } catch {
    report("board_unavailable")
    return plainPage("Jobs temporarily unavailable",'<p>Please try again shortly.</p>',503)
  }
}
