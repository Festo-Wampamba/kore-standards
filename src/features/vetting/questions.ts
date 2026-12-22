import { cosine, embed } from "../matching/embeddings"

export type Question = {
  criterion: string
  prompt: string
  rubric: string
}

export type InterviewJob = {
  title: string
  description: string
  experienceLevel: string
  locationRequirement: string
  city: string | null
  district: string | null
}

type Anchor = {
  text: string
  order: number
}

const FALLBACK_MODEL = "deterministic-vetting-v1"
const EMBEDDING_MODEL = "local-minilm-vetting-v1"

const GENERIC_WORDS = new Set([
  "about",
  "able",
  "candidate",
  "company",
  "ensure",
  "including",
  "job",
  "looking",
  "must",
  "need",
  "position",
  "responsible",
  "responsibilities",
  "role",
  "should",
  "successful",
  "team",
  "will",
  "work",
  "working",
])

const FALLBACK_ANCHORS = [
  "handling the core responsibilities of this role",
  "solving a practical challenge in this role",
  "delivering a measurable result in this role",
]

const FOLLOW_UPS = [
  "What specific example, tool, or decision would show how you would carry that approach out?",
  "What was your personal contribution, and what evidence or measure showed the result?",
  "What constraint or risk did you encounter, and how did you adapt while keeping the work safe and fair?",
  "Who did you need to involve, and how did you communicate the decision or handover?",
]

function cleanText(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—•*:,]+|[\s\-–—•:,]+$/g, "")
    .trim()
}

function normalise(value: string): string {
  return cleanText(value).toLocaleLowerCase().replace(/[^a-z0-9]+/g, " ").trim()
}

function words(value: string): string[] {
  return normalise(value).split(" ").filter(word => word.length > 2 && !GENERIC_WORDS.has(word))
}

function addAnchor(anchors: Anchor[], value: string, order: number) {
  const text = cleanText(value)
  if (text.length < 10 || text.length > 140) return
  const identity = normalise(text)
  if (!identity || anchors.some(anchor => normalise(anchor.text) === identity)) return
  anchors.push({ text, order })
}

function extractAnchors(job: InterviewJob): Anchor[] {
  const anchors: Anchor[] = []
  const description = job.description.replace(/\r\n?/g, "\n")
  let order = 0
  for (const line of description.split(/\n|[.!?;•]+/)) {
    const compact = cleanText(line.replace(/^(?:responsibilities include|you will|the successful candidate will)\s*:?/i, ""))
    if (compact.length <= 140) {
      addAnchor(anchors, compact, order++)
      continue
    }
    for (const part of compact.split(/,|\s+and\s+/i)) addAnchor(anchors, part, order++)
  }

  const specific = anchors
    .map(anchor => ({ ...anchor, specificity: words(anchor.text).length }))
    .sort((left, right) => right.specificity - left.specificity || left.order - right.order)
    .map(({ text, order: anchorOrder }) => ({ text, order: anchorOrder }))
  const role = cleanText(job.title) || "this role"
  for (const fallback of FALLBACK_ANCHORS.map(anchor => anchor.replace(/this role/g, () => role.slice(0,90)))) {
    if (specific.length >= 3) break
    addAnchor(specific, fallback, order++)
  }
  return specific.slice(0, 3)
}

function placeFor(job: InterviewJob): string {
  const places = [job.city, job.district].filter((value): value is string => !!value && value.trim().length > 0)
  return places.length > 0 ? [...new Set(places)].join(", ") : "Uganda"
}

function arrangementFor(job: InterviewJob): string {
  if (job.locationRequirement === "remote") return "remote"
  if (job.locationRequirement === "hybrid") return "hybrid"
  if (job.locationRequirement === "in-office") return "in-office"
  return cleanText(job.locationRequirement) || "listed"
}

async function semanticallyOrder(job: InterviewJob, anchors: Anchor[]): Promise<{ anchors: Anchor[]; usedEmbeddings: boolean }> {
  if (anchors.length < 2) return { anchors, usedEmbeddings: false }
  try {
    const roleText = [job.title, job.description, job.experienceLevel, job.locationRequirement, job.city, job.district]
      .filter(Boolean)
      .join(". ")
    const vectors = await embed([roleText, ...anchors.map(anchor => anchor.text)])
    if (vectors == null || vectors.length !== anchors.length + 1) return { anchors, usedEmbeddings: false }
    const base = vectors[0]
    const scored = anchors.map((anchor, index) => {
      const vector = vectors[index + 1]
      const score = base != null && vector != null && base.length === vector.length
        ? cosine(base, vector)
        : Number.NaN
      return { anchor, score: Number.isFinite(score) ? score : -1 }
    })
    if (scored.every(item => item.score < 0)) return { anchors, usedEmbeddings: false }
    scored.sort((left, right) => right.score - left.score || left.anchor.order - right.anchor.order)
    return { anchors: scored.map(item => item.anchor), usedEmbeddings: true }
  } catch {
    return { anchors, usedEmbeddings: false }
  }
}

function rubric(anchor: string): string {
  return `Human scoring evidence for “${anchor}”: 0 = no answer or unsafe/inapplicable response; 1 = vague or mostly theoretical response with no evidence; 2 = plausible partial approach with limited role-relevant evidence; 3 = clear practical steps, sound judgement, and a concrete example or outcome; 4 = specific, role-relevant evidence with a measurable result, thoughtful trade-offs, and safe, fair practice.`
}

function buildQuestions(job: InterviewJob, anchors: Anchor[]): Question[] {
  const role = cleanText(job.title) || "this role"
  const place = placeFor(job)
  const arrangement = arrangementFor(job)
  const [first, second, third] = anchors
  return [
    {
      criterion: `Practical ${role} judgement`,
      prompt: `For the ${role} role, how would you practically handle ${first.text}? Walk through your first steps, tools or methods, and the checks you would make.`,
      rubric: rubric(first.text),
    },
    {
      criterion: `Evidence of ${role} experience`,
      prompt: `Tell us about a time you handled ${second.text} or a closely comparable task. What did you personally do, what changed, and what evidence shows the outcome?`,
      rubric: rubric(second.text),
    },
    {
      criterion: `Context and collaboration for ${role}`,
      prompt: `Imagine doing this ${arrangement} ${role} role in ${place}. A constraint affects ${third.text}. How would you adapt, communicate with stakeholders, and protect quality, safety, or fairness?`,
      rubric: rubric(third.text),
    },
  ]
}

export async function buildInterview(job: InterviewJob): Promise<{ questions: Question[]; model: string }> {
  const anchors = extractAnchors(job)
  const ordered = await semanticallyOrder(job, anchors)
  return {
    questions: buildQuestions(job, ordered.anchors),
    model: ordered.usedEmbeddings ? EMBEDDING_MODEL : FALLBACK_MODEL,
  }
}

function fallbackFollowUp(question: Question, answer: string): string {
  const text = answer.trim()
  if (!text) return FOLLOW_UPS[0]
  if (/\b\d+(?:\.\d+)?\s*%?|\b(?:result|outcome|improved|reduced|increased|saved)\b/i.test(text)) return FOLLOW_UPS[2]
  if (/\b(?:tool|system|process|step|implemented|built|used)\b/i.test(text)) return FOLLOW_UPS[1]
  if (/\b(?:team|client|stakeholder|manager|communicat|handover)\b/i.test(text)) return FOLLOW_UPS[3]
  if (/evidence|outcome|experience/i.test(question.criterion)) return FOLLOW_UPS[1]
  return FOLLOW_UPS[0]
}

export async function followUp(question: Question, answer: string): Promise<string> {
  const fallback = fallbackFollowUp(question, answer)
  if (!answer.trim()) return fallback
  try {
    const context = `${question.criterion}. ${question.prompt}\nCandidate answer: ${answer.slice(0, 4000)}`
    const vectors = await embed([context, ...FOLLOW_UPS])
    if (vectors == null || vectors.length !== FOLLOW_UPS.length + 1) return fallback
    const base = vectors[0]
    let bestIndex = -1
    let bestScore = -1
    for (let index = 0; index < FOLLOW_UPS.length; index += 1) {
      const vector = vectors[index + 1]
      if (base == null || vector == null || base.length !== vector.length) continue
      const score = cosine(base, vector)
      if (Number.isFinite(score) && score > bestScore) {
        bestScore = score
        bestIndex = index
      }
    }
    return bestIndex >= 0 ? FOLLOW_UPS[bestIndex] : fallback
  } catch {
    return fallback
  }
}
