import { cosine, embed } from "../matching/embeddings"
import type { Question } from "./questions"

export type EvidenceGuide = {
  method: "Local semantic search" | "Keyword search"
  passages: { criterion: string; excerpt: string | null; probe: string }[]
}

const probes = [
  "Which check would catch a mistake in this process? Ask for a concrete example.",
  "What did the candidate personally do, and how was the result checked?",
  "Who needed to be informed? Ask what changed when the original plan became difficult.",
]
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu)
  ?.filter(word => !["what","your","this","that","with","would","from","have","were","about","role"].includes(word)))

// Retrieval only. Compare each response with its own question, never with other applicants.
export async function evidenceGuide(row: { questions: Question[]; answers: string[]; responses: string[] },
  encode = embed): Promise<EvidenceGuide> {
  const groups = row.questions.map((q, index) => {
    const excerpts = [row.answers[index], row.responses[index]].flatMap(text =>
      text.split(/(?<=[.!?])\s+|\n+/u).map(line => line.trim()).filter(Boolean).slice(0, 4)
        .map(line => line.length > 360 ? line.slice(0, 359) + "…" : line))
    return { query: [q.criterion, q.sample?.skill, q.sample?.deliverable, q.prompt].filter(Boolean).join(" "), excerpts }
  })
  const texts = groups.flatMap(group => [group.query, ...group.excerpts])
  const vectors = await encode(texts).catch(() => null)
  const semantic = vectors && vectors.length === texts.length &&
    vectors.every(v => v.length > 0 && v.length === vectors[0].length && v.every(Number.isFinite))
  let offset = 0
  const passages = groups.map(({ query, excerpts }, index) => {
    const key = offset
    offset += 1 + excerpts.length
    const terms = words(query)
    let excerpt = null
    let best = 0
    excerpts.forEach((line, i) => {
      const relevance = semantic ? cosine(vectors[key], vectors[key+i+1])
        : [...words(line)].filter(term => terms.has(term)).length
      if (relevance > best) {
        best = relevance
        excerpt = line
      }
    })
    return { criterion: row.questions[index].criterion, excerpt, probe: probes[index] }
  })
  return { method: semantic ? "Local semantic search" : "Keyword search", passages }
}
