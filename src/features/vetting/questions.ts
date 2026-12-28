import { workSample, type WorkSample } from "./practical"
import { cleanText, FAIR_EVIDENCE_CONTEXTS, questionFocus } from "./guidance"
import { cosine, embed } from "../matching/embeddings"

export type Question = {
  sample?: WorkSample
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

const FALLBACK_MODEL = "deterministic-vetting-v2"
const EMBEDDING_MODEL = "local-minilm-vetting-v2"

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
  return `Human scoring evidence for “${anchor}”: 0 = no answer or unsafe/inapplicable response; 1 = vague or mostly theoretical response with no evidence; 2 = plausible partial approach with limited role-relevant evidence; 3 = clear practical steps, sound judgement, and a concrete example or outcome; 4 = specific, role-relevant evidence with a measurable result, thoughtful trade-offs, and safe, fair practice. Accept relevant examples from ${FAIR_EVIDENCE_CONTEXTS.join(", ")}; do not infer ability from accent, English style, employer prestige, formal job title, district, device, connectivity, disability, gender, or other personal circumstances.`
}

function buildQuestions(job: InterviewJob, anchors: Anchor[]): Question[] {
  const role = cleanText(job.title) || "this role"
  const place = placeFor(job)
  const arrangement = arrangementFor(job)
  const [first, second, third] = anchors
  const sample = workSample(role, first.text)
  return [
    {
      sample,
      criterion: `Practical ${role} judgement`,
      prompt: `For the ${role} role in ${place}, complete the work sample below. Relate your approach to ${first.text}. Use only fictional information.`,
      rubric: rubric(sample.skill),
    },
    {
      criterion: `Evidence of ${role} experience`,
      prompt: `Tell us about a time you handled ${second.text} or a closely comparable task. What did you personally do, what changed, and what evidence shows the outcome? A formal job title or employer name is not required.`,
      rubric: rubric(second.text),
    },
    {
      criterion: `Context and collaboration for ${role}`,
      prompt: `Imagine doing this ${arrangement} ${role} role in ${place}. A constraint affects ${third.text}. How would you adapt, communicate with stakeholders, and protect quality, safety, or fairness? Consider power, network, transport, language, or resource limits only when they are relevant; do not share personal or sensitive details.`,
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

function redactSensitiveDetails(value: string): string {
  return value
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, "contact details")
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, "a link")
    .replace(/\+?\d[\d\s().-]{6,}\d/g, "a contact number")
    .replace(/\b(?:nin|national id|passport|bank|account|password|pin)\b[^,.!?;\n]*/gi, "sensitive details")
}

function answerText(answer: string): string {
  return cleanText(redactSensitiveDetails(answer)).slice(0, 4000)
}

function matchMetric(answer: string): string | null {
  const match = answer.match(/\b\d+(?:\.\d+)?\s*(?:%|(?:percent(?:age)?|minutes?|hours?|days?|weeks?|months?|years?|people|patients?|cases?|items?|shillings?|ugx|ush)\b)/i)
  return match?.[0] ?? null
}

function matchToolOrMethod(answer: string): string | null {
  // Only repeat recognised methods, never arbitrary phrases or names from an answer.
  const match = answer.match(/\b(?:(?:triage|handover|safety|quality|inspection) checklist|checklist|paper register|spreadsheet|Excel|SQL|Power BI|KoboToolbox|DHIS2|QuickBooks|stock card|ledger|reconciliation|field survey|unit tests?|code review)\b/i)
  return match?.[0] ?? null
}

function matchConstraint(answer: string): string | null {
  const match = answer.match(/\b(?:limited|shortage|delay|rural|remote|power|electricity|internet|network|transport|budget|language|safety|privacy|confidential|overload|urgent|risk|constraint)\b/i)
  return match?.[0] ?? null
}

function matchStakeholder(answer: string): string | null {
  const match = answer.match(/\b(?:team|teams|client|customer|patient|patients|community|stakeholder|manager|supervisor|colleague|partner|referral|supplier|leader)\b/i)
  return match?.[0] ?? null
}

type AnswerSignals = {
  metric: string | null
  method: string | null
  constraint: string | null
  stakeholder: string | null
}

function answerSignals(answer: string): AnswerSignals {
  const text = answerText(answer)
  return {
    metric: matchMetric(text),
    method: matchToolOrMethod(text),
    constraint: matchConstraint(text),
    stakeholder: matchStakeholder(text),
  }
}

function adaptiveFollowUp(question: Question, answer: string): string | null {
  const text = answerText(answer)
  if (!text) return null
  const focus = questionFocus(question)
  const signals = answerSignals(answer)

  if (signals.metric != null && signals.method != null) {
    return `You mentioned ${signals.method} and ${signals.metric}. What was the starting point, what part did you personally own for ${focus}, and how did you verify that result?`
  }
  if (signals.metric != null) {
    return `You mentioned ${signals.metric}. What was the baseline, what did you personally do for ${focus}, and how was the result checked?`
  }
  if (signals.constraint != null) {
    return `You mentioned a ${signals.constraint} constraint. How did you adapt for the people affected while keeping the ${focus} work safe and fair, and what evidence supports that choice?`
  }
  if (signals.method != null) {
    return `You mentioned ${signals.method}. Which step mattered most for ${focus}, what did you personally decide, and what evidence showed that it worked?`
  }
  if (signals.stakeholder != null) {
    return `You mentioned a ${signals.stakeholder}. What did you communicate, what did you personally own for ${focus}, and what changed after the handover?`
  }
  return null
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
  const adaptive = adaptiveFollowUp(question, answer)
  const fallback = fallbackFollowUp(question, answer)
  if (!answer.trim()) return fallback
  if (adaptive != null) return adaptive
  try {
    const context = `${question.criterion}. ${question.prompt}\nCandidate answer: ${answerText(answer)}`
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
