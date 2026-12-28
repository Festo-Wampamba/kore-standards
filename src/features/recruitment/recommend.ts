import { cosine, embed } from "../matching/embeddings"
import { skillMentions } from "../vetting/skills"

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
}

// Similarity is only a supporting signal for two explicit skill mentions. It
// is deliberately high enough to keep generic topical similarity from turning
// into a candidate recommendation (for example, "Sales" and "Accounting").
const RELATED_SKILL_THRESHOLD = 0.55

const unique = (values: string[]) => [...new Set(values)]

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

function relatedProfileSkills(
  roleSkills: string[],
  profileSkills: string[],
  vectors: SkillVectors | null,
): Set<string> {
  const related = new Set<string>()
  if (!vectors) return related

  for (const profileSkill of profileSkills) {
    if (roleSkills.includes(profileSkill)) continue
    const profileVector = vectors.profile.get(profileSkill)
    if (!validVector(profileVector)) continue
    for (const roleSkill of roleSkills) {
      const roleVector = vectors.role.get(roleSkill)
      if (!validVector(roleVector) || roleVector.length !== profileVector.length) continue
      const similarity = cosine(profileVector, roleVector)
      if (Number.isFinite(similarity) && similarity >= RELATED_SKILL_THRESHOLD) {
        related.add(profileSkill)
        break
      }
    }
  }
  return related
}

function explanation(skills: string[], matched: string[], related: Set<string>, roleSkills: string[]) {
  if (matched.length > 0) {
    const direct = matched.filter(skill => !related.has(skill))
    return [
      direct.length ? `The vacancy and cover letter both mention ${direct.join(", ")}.` : "",
      related.size ? `The cover letter mentions potentially related skills (${[...related].join(", ")}). Ask how they apply to this work.` : "",
    ].filter(Boolean).join(" ")
  }
  if (skills.length === 0) return "No supported skills were found in the cover letter."
  if (roleSkills.length === 0) return "No supported skills were found in the role."
  return "No shared skill terms found. Review the submitted CV for other evidence."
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
  const roleSkills = unique(skillMentions(`${role.title ?? ""}\n${role.description ?? ""}`))
  const extracted = profiles.map(profile => ({
    profile,
    skills: unique(skillMentions(profile.letter ?? "")),
  }))

  // The fallback is the exact canonical overlap. A local model can add a
  // related label, but never remove an explicit match or a profile.
  const semanticInputs = extracted.filter(item => roleSkills.length > 0 && item.skills.length > 0)
  const semantic = semanticInputs.length > 0
    ? await canonicalSkillVectors(roleSkills, semanticInputs.flatMap(item => item.skills))
    : null

  const rows = extracted.map(({ profile, skills }) => {
    const exact = skills.filter(skill => roleSkills.includes(skill))
    const related = relatedProfileSkills(roleSkills, skills, semantic)
    const matched = skills.filter(skill => exact.includes(skill) || related.has(skill))
    return {
      id: profile.id,
      skills,
      matched,
      reason: explanation(skills, matched, related, roleSkills),
      relevant: matched.length > 0,
    }
  })

  // Preserve the supplied order within each group. Sorting by a hidden score
  // would make a human-facing recommendation look like an automatic decision.
  return rows.sort((left, right) => Number(right.relevant) - Number(left.relevant))
}
