import { JobListingTable } from "@/drizzle/schema"
import { UGANDA_DISTRICTS } from "@/lib/constants/location"

export type MatchJob = Pick<
  typeof JobListingTable.$inferSelect,
  | "id"
  | "title"
  | "description"
  | "city"
  | "district"
  | "wage"
  | "wageInterval"
  | "type"
  | "experienceLevel"
  | "locationRequirement"
>

export type RankedJob = {
  id: string
  score: number
  reasons: string[]
  /**
   * Candidate-facing evidence for the relevance suggestion. This is deliberately
   * descriptive rather than a hiring assessment and contains no CV text.
   */
  explanation?: MatchExplanation
}

export type MatchExplanation = {
  matchedTerms: string[]
  matchedTitleTerms: string[]
  relatedTerms: string[]
  matchedLocations: string[]
  matchedConstraints: string[]
  semantic: boolean
}

type WageInterval = NonNullable<MatchJob["wageInterval"]>
type ExperienceLevel = MatchJob["experienceLevel"]
type JobType = MatchJob["type"]
type LocationRequirement = MatchJob["locationRequirement"]

type SalaryConstraint = {
  amount: number
  interval: WageInterval | null
  relation: "minimum" | "maximum" | "target"
}

type QueryConstraints = {
  locations: string[]
  arrangements: LocationRequirement[]
  levels: ExperienceLevel[]
  types: JobType[]
  salary?: SalaryConstraint
  queryTokens: string[]
}

const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "any",
  "are",
  "around",
  "as",
  "at",
  "based",
  "be",
  "for",
  "from",
  "find",
  "show",
  "please",
  "get",
  "have",
  "i",
  "in",
  "is",
  "job",
  "jobs",
  "looking",
  "me",
  "need",
  "of",
  "on",
  "or",
  "position",
  "positions",
  "role",
  "roles",
  "the",
  "to",
  "want",
  "with",
  "work",
  "worker",
  "year",
  "years",
  "experience",
])

// CV summaries contain section labels and connective words that are useful for
// display but not useful as evidence of a job match. Keep this separate from
// the ordinary search stop words so a user can still search for a word such as
// "education" when using the free-text search.
const PROFILE_STOP_WORDS = new Set([
  "bsc",
  "certification",
  "certifications",
  "company",
  "companies",
  "degree",
  "education",
  "profile",
  "professional",
  "qualification",
  "qualifications",
  "responsibilities",
  "skill",
  "skills",
  "summary",
  "technical",
  "team",
  "teams",
])

const UGANDA_CITIES = [
  "Arua",
  "Busia",
  "Entebbe",
  "Fort Portal",
  "Gulu",
  "Hoima",
  "Iganga",
  "Jinja",
  "Kabale",
  "Kampala",
  "Kasese",
  "Kira",
  "Lira",
  "Masaka",
  "Masindi",
  "Mbarara",
  "Mbale",
  "Mukono",
  "Nansana",
  "Soroti",
  "Tororo",
  "Wakiso",
]

const LOCATION_NAMES = [...new Set([...UGANDA_DISTRICTS, ...UGANDA_CITIES])]

const ARRANGEMENT_ALIASES: Array<{
  value: LocationRequirement
  aliases: string[]
}> = [
  { value: "remote", aliases: ["remote", "work from home", "wfh", "home based", "home-based"] },
  { value: "hybrid", aliases: ["hybrid"] },
  { value: "in-office", aliases: ["in office", "in-office", "onsite", "on-site", "office based"] },
]

const LEVEL_ALIASES: Array<{
  value: ExperienceLevel
  aliases: string[]
}> = [
  { value: "junior", aliases: ["junior", "entry level", "entry-level", "graduate", "trainee"] },
  { value: "mid-level", aliases: ["mid level", "mid-level", "midlevel", "intermediate", "associate"] },
  { value: "senior", aliases: ["senior", "lead", "principal", "manager", "experienced"] },
]

const TYPE_ALIASES: Array<{
  value: JobType
  aliases: string[]
}> = [
  { value: "internship", aliases: ["internship", "intern"] },
  { value: "part-time", aliases: ["part time", "part-time", "parttime"] },
  { value: "full-time", aliases: ["full time", "full-time", "fulltime", "permanent"] },
  { value: "contract", aliases: ["contract", "contractor", "freelance", "temporary"] },
]

const SALARY_TERMS = new Set([
  "annual",
  "annum",
  "day",
  "daily",
  "earn",
  "earning",
  "monthly",
  "month",
  "pay",
  "per",
  "paying",
  "salary",
  "shillings",
  "shs",
  "ugx",
  "ush",
  "wage",
  "year",
  "yearly",
])

const MONEY_PATTERN = /(?:ugx|ush|shs|shillings?)?\s*(\d[\d,.]*)\s*(million|billion|[kmb](?![a-z]))?/gi

// These are intentionally narrow, human-readable equivalence classes. They
// help a CV that says "JS" surface a vacancy that says "JavaScript" without
// turning an arbitrary word overlap into a candidate decision. Concept matches
// are only enabled for CV recommendations or an already semantic-ranked query;
// the ordinary keyword fallback remains deterministic and conservative.
const TALENT_ALIASES: Array<{ label: string; aliases: string[] }> = [
  { label: "software development", aliases: ["software", "developer", "engineer", "engineering", "programmer", "programming", "backend", "frontend", "full stack", "fullstack", "api"] },
  { label: "JavaScript", aliases: ["javascript", "java script", "js", "node", "node js", "nodejs"] },
  { label: "TypeScript", aliases: ["typescript", "type script", "ts"] },
  { label: "databases", aliases: ["database", "databases", "sql", "postgres", "postgresql", "mysql", "mongodb"] },
  { label: "data and analytics", aliases: ["data", "analytics", "analyst", "reporting", "dashboard", "dashboards"] },
  { label: "finance and accounting", aliases: ["finance", "financial", "accounting", "accountant", "bookkeeping", "bookkeeper", "ledger", "ledgers"] },
  { label: "healthcare", aliases: ["healthcare", "clinical", "nursing", "nurse", "midwife", "patient care", "hospital"] },
  { label: "agriculture", aliases: ["agriculture", "agronomy", "agronomist", "farming", "farmer", "crop", "crops"] },
  { label: "procurement", aliases: ["procurement", "purchasing", "sourcing", "supplier", "suppliers"] },
  { label: "customer support", aliases: ["customer support", "customer service", "helpdesk", "help desk", "call centre", "call center"] },
]

function normalize(value: string): string {
  return value
    .toLocaleLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

function tokenize(value: string): string[] {
  return normalize(value).match(/[a-z0-9]+/g) ?? []
}

function stem(token: string): string {
  if (token.length > 5 && token.endsWith("ies")) return `${token.slice(0, -3)}y`
  if (token.length > 4 && token.endsWith("ing")) return token.slice(0, -3)
  if (token.length > 4 && token.endsWith("ed")) return token.slice(0, -2)
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) return token.slice(0, -1)
  return token
}

function tokenSet(value: string | null | undefined): Set<string> {
  return new Set(tokenize(value ?? "").map(stem))
}

function containsAlias(text: string, alias: string): boolean {
  return ` ${text} `.includes(` ${normalize(alias)} `)
}

function addAliases<T extends string>(
  text: string,
  definitions: Array<{ value: T; aliases: string[] }>,
  usedTerms: Set<string>,
): T[] {
  const found: T[] = []
  for (const definition of definitions) {
    if (definition.aliases.some(alias => containsAlias(text, alias))) {
      found.push(definition.value)
      for (const alias of definition.aliases) {
        if (containsAlias(text, alias)) {
          for (const token of tokenize(alias)) usedTerms.add(token)
        }
      }
    }
  }
  return [...new Set(found)]
}

function parseSalary(query: string, usedTerms: Set<string>): SalaryConstraint | undefined {
  const normalizedQuery = query
    .toLocaleLowerCase()
    .replace(/[^a-z0-9.,<>=\s-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
  const hasSalaryCue =
    /\b(?:salary|pay|wage|earn|earning|ugx|ush|shs|shillings?|monthly|month|daily|day|yearly|annual|annum)\b/i.test(normalizedQuery) ||
    /\d[\d,.]*\s*(?:k|m|b|million|billion)\b/i.test(normalizedQuery)
  if (!hasSalaryCue) return undefined

  const interval: WageInterval | null = /\b(?:day|daily)\b/i.test(normalizedQuery)
    ? "daily"
    : /\b(?:year|yearly|annual|annum)\b/i.test(normalizedQuery)
      ? "yearly"
      : /\b(?:month|monthly)\b/i.test(normalizedQuery)
        ? "monthly"
        : null

  MONEY_PATTERN.lastIndex = 0
  const amountMatches = [...normalizedQuery.matchAll(MONEY_PATTERN)]
  MONEY_PATTERN.lastIndex = 0
  const amountMatch = amountMatches.find(match => {
    const raw = Number(match[1].replace(/,/g, ""))
    const suffix = match[2]?.toLocaleLowerCase()
    const after = normalizedQuery.slice((match.index ?? 0) + match[0].length)
    const isExperienceCount = /^\s*years?\b/.test(after)
    return !isExperienceCount && Number.isFinite(raw) && raw > 0 &&
      (suffix != null || raw >= 1_000)
  })
  if (amountMatch == null) return undefined

  for (const token of SALARY_TERMS) {
    if (containsAlias(normalizedQuery, token)) usedTerms.add(token)
  }
  for (const phrase of [
    "at least",
    "minimum",
    "min",
    "more than",
    "above",
    "over",
    "starting",
    "from",
    "up to",
    "maximum",
    "max",
    "less than",
    "below",
    "under",
    "not more than",
  ]) {
    if (containsAlias(normalizedQuery, phrase)) {
      for (const token of tokenize(phrase)) usedTerms.add(token)
    }
  }
  for (const token of amountMatch[0].match(/[a-z0-9]+/g) ?? []) usedTerms.add(token)

  const rawAmount = Number(amountMatch[1].replace(/,/g, ""))
  if (!Number.isFinite(rawAmount)) return undefined
  const suffix = amountMatch[2]?.toLocaleLowerCase()
  const multiplier = suffix === "k" ? 1_000 : suffix === "m" || suffix === "million"
    ? 1_000_000
    : suffix === "b" || suffix === "billion"
      ? 1_000_000_000
      : 1
  const amount = rawAmount * multiplier
  if (amount <= 0 || (suffix == null && amount < 1_000)) return undefined

  const beforeAmount = normalizedQuery.slice(0, amountMatch.index)
  const relation: SalaryConstraint["relation"] =
    /(?:up to|maximum|max|less than|below|under|not more than|<=)\s*$/.test(beforeAmount)
      ? "maximum"
      : /(?:at least|minimum|min|more than|above|over|starting|from|>=)\s*$/.test(beforeAmount)
        ? "minimum"
        : "target"

  return { amount, interval, relation }
}

function parseQuery(query: string, profile = false): QueryConstraints {
  const text = normalize(query)
  const usedTerms = new Set<string>()
  const locations = LOCATION_NAMES.filter(location => {
    const matched = containsAlias(text, location)
    if (matched) for (const token of tokenize(location)) usedTerms.add(token)
    return matched
  })
  const arrangements = addAliases(text, ARRANGEMENT_ALIASES, usedTerms)
  const levels = addAliases(text, LEVEL_ALIASES, usedTerms)
  const types = addAliases(text, TYPE_ALIASES, usedTerms)
  const salary = parseSalary(query, usedTerms)
  if (salary) for (const token of tokenize(text)) if (/^\d+[kmb]?$/.test(token)) usedTerms.add(token)

  const queryTokens = [...new Set(tokenize(text))].filter(token => {
    return !STOP_WORDS.has(token) && (!profile || !PROFILE_STOP_WORDS.has(token)) &&
      !usedTerms.has(token) && token.length > 1
  })

  return { locations, arrangements, levels, types, salary, queryTokens }
}

function salaryMatches(job: MatchJob, constraint: SalaryConstraint): boolean {
  if (job.wage == null || job.wageInterval == null) return false
  if (constraint.interval != null && job.wageInterval !== constraint.interval) return false
  const actual = job.wage
  const requested = constraint.amount
  if (constraint.relation === "minimum") return actual >= requested
  if (constraint.relation === "maximum") return actual <= requested
  return Math.abs(actual - requested) <= Math.max(requested * 0.2, 1)
}

function formatSalary(constraint: SalaryConstraint): string {
  const amount = new Intl.NumberFormat("en-UG", { maximumFractionDigits: 0 }).format(constraint.amount)
  const interval = constraint.interval == null
    ? ""
    : `/${constraint.interval === "daily" ? "day" : constraint.interval === "yearly" ? "year" : "month"}`
  const relation = constraint.relation === "minimum"
    ? "at least"
    : constraint.relation === "maximum"
      ? "up to"
      : "around"
  return `${relation} UGX ${amount}${interval}`
}

function matchingTokens(job: MatchJob, queryTokens: string[]): {
  all: string[]
  title: string[]
} {
  const title = tokenSet(job.title)
  const description = tokenSet(job.description)
  const location = tokenSet([job.city, job.district].filter(Boolean).join(" "))
  const structured = tokenSet(`${job.type} ${job.experienceLevel} ${job.locationRequirement}`)
  const all: string[] = []
  const titleMatches: string[] = []
  for (const queryToken of queryTokens) {
    const queryStem = stem(queryToken)
    if (title.has(queryStem)) titleMatches.push(queryToken)
    if (title.has(queryStem) || description.has(queryStem) || location.has(queryStem) || structured.has(queryStem)) {
      all.push(queryToken)
    }
  }
  return { all, title: titleMatches }
}

function matchingTalentAliases(job: MatchJob, query: string): string[] {
  const queryText = normalize(query)
  const jobText = normalize([
    job.title,
    job.description,
    job.type,
    job.experienceLevel,
    job.locationRequirement,
  ].filter(Boolean).join(" "))
  return TALENT_ALIASES
    .filter(group => group.aliases.some(alias => containsAlias(queryText, alias)) &&
      group.aliases.some(alias => containsAlias(jobText, alias)))
    .map(group => group.label)
}

function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value))
}

function roundScore(value: number): number {
  return Math.round(clamp(value) * 10_000) / 10_000
}

export function rankJobs(
  query: string,
  jobs: MatchJob[],
  similarities?: ReadonlyMap<string, number>,
  profile = false,
): RankedJob[] {
  const cleanedQuery = profile
    ? query.replace(/^\s*(?:Skills?|Technical skills?|Work experience|Professional experience|Experience|Education|Qualifications?|Summary|Profile|Projects?)\s*:?\s*$/gim, " ")
    : query
  const constraints = parseQuery(cleanedQuery, profile)
  if (constraints.queryTokens.length === 0 && constraints.locations.length === 0 &&
    constraints.arrangements.length === 0 && constraints.levels.length === 0 &&
    constraints.types.length === 0 && constraints.salary == null) {
    return []
  }

  const hasSemantic = similarities != null && similarities.size > 0
  const ranked: Array<RankedJob & { index: number }> = []

  jobs.forEach((job, index) => {
    const reasons: string[] = []
    const matched = matchingTokens(job, constraints.queryTokens)
    const allowTalentAliases = profile || hasSemantic
    const relatedTerms = allowTalentAliases ? matchingTalentAliases(job, cleanedQuery) : []
    const keywordScore = constraints.queryTokens.length === 0
      ? 0
      : matched.all.length / constraints.queryTokens.length
    const titleScore = constraints.queryTokens.length === 0
      ? 0
      : matched.title.length / constraints.queryTokens.length
    const relatedScore = constraints.queryTokens.length === 0
      ? 0
      : Math.min(1, relatedTerms.length / Math.max(1, Math.min(constraints.queryTokens.length, 3)))
    const lexicalScore = clamp(keywordScore * 0.7 + titleScore * 0.3 + (allowTalentAliases ? relatedScore * 0.12 : 0))

    let requestedConstraints = 0
    let matchedConstraints = 0
    const jobLocation = normalize([job.city, job.district].filter(Boolean).join(" "))
    const remoteWithoutPlace = job.locationRequirement === "remote" && job.city == null && job.district == null
    const locationMatch = constraints.locations.length === 0 || remoteWithoutPlace || constraints.locations.some(location =>
      containsAlias(jobLocation, location),
    )
    if (constraints.locations.length > 0) {
      requestedConstraints += 1
      if (locationMatch) {
        matchedConstraints += 1
        reasons.push(remoteWithoutPlace ? "Remote vacancy" : `Matches ${constraints.locations.filter(location => containsAlias(jobLocation, location)).join("/")} location`)
      }
    }

    const arrangementMatch = constraints.arrangements.length === 0 ||
      constraints.arrangements.includes(job.locationRequirement)
    if (constraints.arrangements.length > 0) {
      requestedConstraints += 1
      if (arrangementMatch) {
        matchedConstraints += 1
        reasons.push(`Matches ${job.locationRequirement === "in-office" ? "in-office" : job.locationRequirement} work arrangement`)
      }
    }

    const levelMatch = constraints.levels.length === 0 || constraints.levels.includes(job.experienceLevel)
    if (constraints.levels.length > 0) {
      requestedConstraints += 1
      if (levelMatch) {
        matchedConstraints += 1
        reasons.push(`Matches ${job.experienceLevel} level`)
      }
    }

    const typeMatch = constraints.types.length === 0 || constraints.types.includes(job.type)
    if (constraints.types.length > 0) {
      requestedConstraints += 1
      if (typeMatch) {
        matchedConstraints += 1
        reasons.push(`Matches ${job.type} role type`)
      }
    }

    const salaryMatch = constraints.salary == null || salaryMatches(job, constraints.salary)
    if (constraints.salary != null) {
      requestedConstraints += 1
      if (salaryMatch) {
        matchedConstraints += 1
        reasons.push(`Matches salary requirement: ${formatSalary(constraints.salary)}`)
      }
    }

    const constraintScore = requestedConstraints === 0
      ? 0
      : matchedConstraints / requestedConstraints
    const similarity = similarities?.get(job.id)
    const semanticScore = similarity == null || !Number.isFinite(similarity)
      ? 0
      : clamp(similarity)

    if (matched.title.length > 0) reasons.unshift(`Title matches ${matched.title.slice(0, 3).join(", ")}`)
    else if (matched.all.length > 0) reasons.unshift(`Matches keywords ${matched.all.slice(0, 3).join(", ")}`)
    if (relatedTerms.length > 0) reasons.push(`Related skills: ${relatedTerms.slice(0, 3).join(", ")}`)
    if (semanticScore >= 0.35) reasons.push("Related skills or job description")

    if (!profile && (!locationMatch || !arrangementMatch || !levelMatch || !typeMatch || !salaryMatch)) return

    const hasLexicalMatch = lexicalScore > 0
    const hasConstraintMatch = constraintScore > 0
    if (constraints.queryTokens.length > 0 && !hasLexicalMatch && semanticScore < 0.35) return
    if (!hasLexicalMatch && !hasConstraintMatch && semanticScore < 0.35) return

    let score: number
    if (hasSemantic && similarity != null && Number.isFinite(similarity)) {
      score = lexicalScore * 0.55 + constraintScore * 0.25 + semanticScore * 0.2
    } else {
      score = lexicalScore * 0.7 + constraintScore * 0.3
    }
    const matchedLocations = constraints.locations.filter(location => containsAlias(jobLocation, location))
    const explanationConstraints = reasons.filter(reason =>
      (reason.startsWith("Matches ") && !reason.startsWith("Matches keywords")) || reason === "Remote vacancy",
    )
    ranked.push({
      id: job.id,
      score: roundScore(score),
      reasons,
      explanation: {
        matchedTerms: matched.all.slice(0, 8),
        matchedTitleTerms: matched.title.slice(0, 8),
        relatedTerms: relatedTerms.slice(0, 8),
        matchedLocations,
        matchedConstraints: explanationConstraints.slice(0, 8),
        semantic: semanticScore >= 0.35,
      },
      index,
    })
  })

  return ranked
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ id, score, reasons, explanation }) => ({ id, score, reasons, explanation }))
}
