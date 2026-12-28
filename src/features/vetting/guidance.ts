import type { Question } from "./questions"

export const FAIR_EVIDENCE_CONTEXTS = [
  "paid work",
  "informal work",
  "volunteering",
  "study or training",
  "community work",
  "family enterprise",
]

export function cleanText(value: string): string {
  return value
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—•*:,]+|[\s\-–—•:,]+$/g, "")
    .trim()
}

export function questionFocus(question: Question): string {
  const criterion = cleanText(question.criterion)
    .replace(/^(?:practical|evidence of|context and collaboration for)\s+/i, "")
  if (criterion.length >= 3 && criterion.length <= 90) return criterion
  const prompt = cleanText(question.prompt).split(/[.!?]/)[0]
  return prompt.length >= 3 ? prompt.slice(0, 90) : "this role"
}

export function candidateGuidance(question: Question): string[] {
  if (question.sample) return [
    "Use the supplied facts. If something is missing, explain your assumption and how you would check it.",
    "Write the requested work in the answer box. Short steps, tables in plain text and bullet points are welcome.",
    "Keep personal and confidential details out of the sample. You can also discuss it in a human interview.",
  ]
  const focus = questionFocus(question)
  return [
    `Focus on ${focus} and one concrete situation; a formal job title or employer name is not required.`,
    "Explain what you personally did, what changed, and what evidence or observation helped you learn from it.",
    `Examples from ${FAIR_EVIDENCE_CONTEXTS.join(", ")} are welcome. Do not include names, contact details, identity numbers, health information, or other sensitive details.`,
  ]
}
