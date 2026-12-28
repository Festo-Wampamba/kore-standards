import { cosine, embed } from "../matching/embeddings"
import { skillAliases, skillMentions } from "../vetting/skills"

export type RecommendationRole = {
  title: string
  description: string
}

export type RecommendationProfile = {
  id: string
  letter: string | null
}

export type CandidateRecommendation = {
  id: string
  skills: string[]
  matched: string[]
  reason: string
  relevant: boolean
  directCount?: number
}

// Similarity is only a supporting signal for two explicit skill mentions. It
// is deliberately high enough to keep generic topical similarity from turning
// into a candidate recommendation (for example, "Sales" and "Accounting").
const RELATED_SKILL_THRESHOLD = 0.55
const SENTENCE_BREAK = "korebreaktoken"

const NEGATION_BEFORE = [
  /\b(?:no|without|never|lack|lacks|lacked|lacking|cannot)\b(?:\s+[a-z0-9&]+){0,8}\s*$/u,
  /\b(?:not|don\s+t|doesn\s+t|didn\s+t|haven\s+t|hasn\s+t|hadn\s+t|can\s+t)\b(?:\s+[a-z0-9&]+){0,8}\s*$/u,
]
const NEGATION_AFTER = /^\s*(?:is|are|was|were|be|being)?\s+(?:not\s+(?:a|an|any)?\s*(?:required|needed|necessary|used|available|applicable|proficient|experienced|familiar|comfortable)|optional|unneeded|unnecessary)\b/u

const unique = (values: string[]) => [...new Set(values)]

const normalise = (value: string) => value.normalize("NFKC").toLocaleLowerCase()
  .split(/\s+/u).filter(token => !token.includes("@") && !token.includes("://")).join(" ")
  .replace(/[^\p{L}\p{N}&]+/gu, " ").trim()

const normaliseWithSentenceBreaks = (value: string) => normalise(
  value.replace(/[!?;]+/gu, ` ${SENTENCE_BREAK} `)
    .replace(/\.(?=\s|$)/gu, ` ${SENTENCE_BREAK} `)
    .replace(/\r?\n+/gu, ` ${SENTENCE_BREAK} `),
)

type Mention = { start: number, end: number }
type ExtractedSkills = { skills: string[], positive: string[], negated: string[] }

function aliasesFor(skill: string) {
  return unique([skill, ...skillAliases(skill)]).map(normalise).filter(Boolean)
}

function mentionLocations(source: string, skill: string): Mention[] {
  const locations: Mention[] = []
  for (const alias of aliasesFor(skill)) {
    const needle = ` ${alias} `
    let offset = source.indexOf(needle)
    while (offset >= 0) {
      const start = offset + 1
      locations.push({ start, end: start + alias.length })
      offset = source.indexOf(needle, offset + 1)
    }
  }
  return locations.sort((left, right) => left.start - right.start)
}

function negatedMention(source: string, mention: Mention) {
  const boundary = source.lastIndexOf(SENTENCE_BREAK, mention.start)
  const sentenceStart = boundary < 0 ? 0 : boundary + SENTENCE_BREAK.length
  const sentenceEnd = source.indexOf(SENTENCE_BREAK, mention.end)
  const before = source.slice(sentenceStart, mention.start)
  const after = source.slice(mention.end, sentenceEnd < 0 ? source.length : sentenceEnd)
  if (/\bnot\s+only\b/u.test(before) || /\b(?:not|don\s+t)\s+(?:lack|lacking|without)\b/u.test(before)) return false
  return NEGATION_BEFORE.some(pattern => pattern.test(before)) || NEGATION_AFTER.test(after)
}

function extractSkills(text: string): ExtractedSkills {
  const skills = unique(skillMentions(text))
  const source = ` ${normaliseWithSentenceBreaks(text)} `
  const positive: string[] = []
  const negated: string[] = []
  for (const skill of skills) {
    const locations = mentionLocations(source, skill)
    const isNegated = locations.length > 0 && locations.every(location => negatedMention(source, location))
    if (isNegated) negated.push(skill)
    else positive.push(skill)
  }
  return { skills, positive, negated }
}

type SkillVectors = {
  role: Map<string, number[]>
  profile: Map<string, number[]>
}

function validVector(value: number[] | undefined): value is number[] {
  return !!value && value.length > 0 && value.every(Number.isFinite)
}

/**
 * Embed only canonical labels returned by skillMentions. In particular, a
 * cover letter is never passed to the model: names, contact details, places,
 * and other non-skill text cannot become a recommendation signal or an
 * explanation.
 */
async function canonicalSkillVectors(roleSkills: string[], profileSkills: string[]): Promise<SkillVectors | null> {
  const labels = unique([...roleSkills, ...profileSkills])
  if (labels.length === 0) return null

  const vectors = await embed(labels).catch(() => null)
  if (!vectors || vectors.length !== labels.length || vectors.some(vector => !validVector(vector))) return null

  const role = new Map<string, number[]>()
  const profile = new Map<string, number[]>()
  roleSkills.forEach((skill, index) => role.set(skill, vectors[index]))
  profileSkills.forEach(skill => profile.set(skill, vectors[labels.indexOf(skill)]))
  return { role, profile }
}

type SemanticEvidence = {
  profileSkill: string
  roleSkill: string
  similarity: number
}

function relatedProfileSkills(
  roleSkills: string[],
  profileSkills: string[],
  vectors: SkillVectors | null,
): Map<string, SemanticEvidence> {
  const related = new Map<string, SemanticEvidence>()
  if (!vectors) return related

  for (const profileSkill of profileSkills) {
    if (roleSkills.includes(profileSkill)) continue
    const profileVector = vectors.profile.get(profileSkill)
    if (!validVector(profileVector)) continue
    let best: SemanticEvidence | undefined
    for (const roleSkill of roleSkills) {
      const roleVector = vectors.role.get(roleSkill)
      if (!validVector(roleVector) || roleVector.length !== profileVector.length) continue
      const similarity = cosine(profileVector, roleVector)
      if (Number.isFinite(similarity) && similarity >= RELATED_SKILL_THRESHOLD &&
        (!best || similarity > best.similarity)) {
        best = { profileSkill, roleSkill, similarity }
      }
    }
    if (best) related.set(profileSkill, best)
  }
  return related
}

type ExplanationInput = {
  skills: string[]
  matched: string[]
  direct: string[]
  semantic: SemanticEvidence[]
  missing: string[]
  negated: string[]
  roleSkills: string[]
}

function explanation(input: ExplanationInput) {
  const intro = input.skills.length === 0
    ? "No supported skills were found in the cover letter."
    : input.roleSkills.length === 0
      ? "No supported skills were found in the role."
      : input.matched.length === 0
        ? "No shared skill terms found. Review the submitted CV for other evidence."
        : ""
  const evidence: string[] = []
  if (input.direct.length) {
    evidence.push(`Direct evidence: The vacancy and cover letter both mention ${input.direct.join(", ")}.`)
  }
  if (input.semantic.length) {
    evidence.push(`Semantic evidence: The cover letter mentions potentially related skills (${input.semantic
      .map(item => `${item.profileSkill} related to ${item.roleSkill}`).join(", ")}). Ask how they apply to this work.`)
  }
  if (input.missing.length) {
    evidence.push(`Missing skill prompts: ${input.missing.slice(0, 3)
      .map(skill => `Ask for a concrete example of ${skill} and how the result was checked`)
      .join(". ")}.`)
  }
  if (input.negated.length) {
    evidence.push(`Negated mentions were not treated as evidence: ${input.negated.join(", ")}.`)
  }
  return [intro, ...evidence].filter(Boolean).join(" ")
}

/**
 * Suggest introduced candidates for one role using only skill mentions in the
 * shared cover letters. Every profile is returned so that this is a review aid,
 * not an automated rejection or a scored hiring decision.
 */
export async function recommend(
  role: RecommendationRole,
  profiles: RecommendationProfile[],
): Promise<CandidateRecommendation[]> {
  const roleExtracted = extractSkills(`${role.title ?? ""}\n${role.description ?? ""}`)
  const roleSkills = roleExtracted.positive
  const extracted = profiles.map(profile => ({
    profile,
    extracted: extractSkills(profile.letter ?? ""),
  }))

  // The fallback is the exact canonical overlap. A local model can add a
  // related label, but never remove an explicit match or a profile.
  const semanticInputs = extracted.filter(item => roleSkills.length > 0 && item.extracted.positive.length > 0)
  const semantic = semanticInputs.length > 0
    ? await canonicalSkillVectors(roleSkills, semanticInputs.flatMap(item => item.extracted.positive))
    : null

  const rows = extracted.map(({ profile, extracted: candidate }, index) => {
    const roleSet = new Set(roleSkills)
    const exact = candidate.positive.filter(skill => roleSet.has(skill))
    const semanticByProfile = relatedProfileSkills(roleSkills, candidate.positive, semantic)
    const semanticEvidence = candidate.positive
      .map(skill => semanticByProfile.get(skill))
      .filter((item): item is SemanticEvidence => !!item)
    const exactSet = new Set(exact)
    const semanticSet = new Set(semanticEvidence.map(item => item.profileSkill))
    const matched = candidate.skills.filter(skill => exactSet.has(skill) || semanticSet.has(skill))
    const coveredRoleSkills = new Set(exact)
    semanticEvidence.forEach(item => coveredRoleSkills.add(item.roleSkill))
    const missing = roleSkills.filter(skill => !coveredRoleSkills.has(skill))
    return {
      id: profile.id,
      skills: candidate.skills,
      matched,
      reason: explanation({
        skills: candidate.skills,
        matched,
        direct: exact,
        semantic: semanticEvidence,
        missing,
        negated: candidate.negated.filter(skill => !candidate.positive.includes(skill)),
        roleSkills,
      }),
      relevant: matched.length > 0,
      directCount: exact.length,
      semanticCount: semanticEvidence.length,
      semanticSimilarity: semanticEvidence.reduce((sum, item) => sum + item.similarity, 0),
      coverage: coveredRoleSkills.size / Math.max(1, roleSkills.length),
      index,
    }
  })

  // Order the review queue by transparent evidence strength: explicit shared
  // terms first, then local semantic suggestions, then profiles with no
  // supported overlap. Ties retain the supplied order and every profile is
  // still returned; this is a review aid, not an automatic hiring decision.
  return rows.sort((left, right) =>
    Number(right.relevant) - Number(left.relevant) ||
    right.directCount - left.directCount ||
    right.coverage - left.coverage ||
    right.semanticCount - left.semanticCount ||
    right.semanticSimilarity - left.semanticSimilarity ||
    left.index - right.index,
  ).map(row => ({
    id: row.id,
    skills: row.skills,
    matched: row.matched,
    reason: row.reason,
    relevant: row.relevant,
    directCount: row.directCount,
  }))
}
