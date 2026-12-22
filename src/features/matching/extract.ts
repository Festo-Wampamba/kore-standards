import { spawn } from "node:child_process"
import { maxResumeBytes } from "../users/resumeLimits"

const MAX_PDF_BYTES = maxResumeBytes
const MAX_TEXT_BYTES = 128 * 1024
const PDF_TIMEOUT_MS = 4_000
const MAX_INPUT_CHARS = 250_000
const MAX_CANDIDATES = 48
const MAX_CANDIDATES_PER_CATEGORY = 16
const MAX_SUMMARY_CHARS = 1_000
const MAX_SUMMARY_LINES = 8

const emailPattern = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i
const urlPattern = /(?:https?:\/\/|www\.|linkedin\.com|github\.com|mailto:)/i
const phonePattern = /(?:\+\d[\d\s().-]{7,}\d|\b0\d{2,3}[\s-]\d{3,4}[\s-]\d{3,4}\b)/
const contactLabelPattern = /\b(?:e-?mail|phone|mobile|tel(?:ephone)?|address|linkedin|github|website|portfolio)\s*:/i

type Category = "skills" | "experience" | "qualifications"

type SummaryCandidate = {
  text: string
  category: Category
  order: number
}

const categoryLabels: Record<Category, string> = {
  skills: "Skills",
  experience: "Experience",
  qualifications: "Qualifications",
}

const categoryPrompts: Record<Category, string> = {
  skills: "skills, tools, technologies, programming languages, methods, and professional competencies",
  experience: "work experience, employment history, responsibilities, achievements, and professional projects",
  qualifications: "education, academic qualifications, certifications, training, and professional credentials",
}

const categoryOrder: Category[] = ["skills", "experience", "qualifications"]

function normaliseLine(value: string): string {
  return value
    .replace(/[\u0000\f]/g, " ")
    .replace(/[ \t]+/g, " ")
    .trim()
}

function cleanExtractedText(value: string): string | null {
  // Poppler preserves column gaps with -layout. Only split a table when
  // both column headers name CV sections, so ordinary aligned dates stay intact.
  const lines: string[] = []
  let columns: string[] | undefined
  for (const raw of value.replace(/\r\n?/g, "\n").split("\n")) {
    if (raw.includes("\f")) columns = undefined
    const line = normaliseLine(raw)
    if (!line) continue
    const cells = raw.trim().split(/[ \t]{3,}/).map(normaliseLine)
    if (cells.length === 2 && cells.every(cell => sectionCategory(cell))) {
      columns = cells
      continue
    }
    if (columns && cells.length === 2) {
      for (const [i, cell] of cells.entries()) lines.push(columns[i], cell)
    } else {
      columns = undefined
      lines.push(line)
    }
  }
  if (lines.length === 0) return null
  const text = lines.join("\n").trim()
  return text.length >= 12 ? text : null
}

/**
 * Extracts text with the host's pdftotext binary. Both input and output are
 * piped: no temporary files, logs, or shell interpolation are involved.
 */
export async function extractPdfText(content: Buffer): Promise<string | null> {
  if (!Buffer.isBuffer(content) || content.length === 0 || content.length > MAX_PDF_BYTES) {
    return null
  }
  if (!content.subarray(0, 5).toString("latin1").startsWith("%PDF-")) return null

  return new Promise(resolve => {
    let child: ReturnType<typeof spawn>
    try {
      child = spawn("pdftotext", ["-layout", "-enc", "UTF-8", "-", "-"], {
        stdio: ["pipe", "pipe", "pipe"],
        env: { PATH: process.env.PATH ?? "/usr/bin:/bin" } as unknown as NodeJS.ProcessEnv,
        windowsHide: true,
      })
    } catch {
      resolve(null)
      return
    }

    const chunks: Buffer[] = []
    let outputBytes = 0
    let settled = false
    const timerRef: { current?: ReturnType<typeof setTimeout> } = {}

    const finish = (result: string | null) => {
      if (settled) return
      settled = true
      if (timerRef.current != null) clearTimeout(timerRef.current)
      if (child.exitCode == null && child.signalCode == null && !child.killed) {
        try {
          child.kill("SIGKILL")
        } catch {
          // The process may have exited between the state check and kill.
        }
      }
      resolve(result)
    }
    const timeout = setTimeout(() => finish(null), PDF_TIMEOUT_MS)
    timerRef.current = timeout
    timeout.unref()

    if (child.stdin == null || child.stdout == null || child.stderr == null) {
      finish(null)
      return
    }

    child.stdout.on("data", chunk => {
      if (settled) return
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
      outputBytes += buffer.length
      if (outputBytes > MAX_TEXT_BYTES) {
        finish(null)
        return
      }
      chunks.push(buffer)
    })

    // Consume stderr without exposing document contents or provider details.
    child.stderr.resume()
    child.on("error", () => finish(null))
    child.stdin.on("error", () => finish(null))
    child.on("close", (code, signal) => {
      if (settled) return
      if (signal != null || code !== 0) {
        finish(null)
        return
      }
      finish(cleanExtractedText(Buffer.concat(chunks).toString("utf8")))
    })

    try {
      child.stdin.end(content)
    } catch {
      finish(null)
    }
  })
}

function sectionCategory(line: string): Category | null {
  const value = line
    .toLocaleLowerCase()
    .replace(/[&/|:–—-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()

  if (value.length > 80) return null
  if (/^(?:(?:technical )?skills|(?:technical )?skills tools|skills tools|core competencies|competencies|technologies|tools|languages)$/.test(value)) return "skills"
  if (/^(?:work|professional|employment|career) (?:experience|history)$/.test(value)) return "experience"
  if (/^(?:experience|projects?|achievements?|professional summary|summary|profile|objective|employment)$/.test(value)) return "experience"
  if (/^(?:education|academic background|qualifications?|certifications?|training|degrees?|licenses?)(?: (?:certifications?|qualifications?|training))?$/.test(value)) {
    return "qualifications"
  }
  return null
}

function inlineSection(line: string): { category: Category; value: string } | null {
  const match = /^(skills?|(?:technical )?skills\s*(?:&|and)\s*tools|competencies|technologies|tools|experience|employment history|work experience|education(?:\s*(?:&|and)\s*(?:certifications|qualifications))?|qualifications?|certifications?|training)\s*:\s*(.+)$/i.exec(line)
  if (!match) return null
  const category = sectionCategory(match[1])
  return category == null ? null : { category, value: match[2] }
}

function removeContactLine(value: string): string | null {
  if (emailPattern.test(value) || urlPattern.test(value) || phonePattern.test(value)) return null
  if (contactLabelPattern.test(value)) return null
  if (/^(?:references|referees)\b.*(?:available|provided|request)/i.test(value)) return null
  return value
}

function splitLongLine(value: string): string[] {
  if (value.length <= 280) return [value]
  const pieces = value.split(/\s*[•·;]\s*|(?<=[.!?])\s+/).map(part => part.trim()).filter(Boolean)
  return pieces.length > 1 ? pieces : [value.slice(0, 280).trimEnd()]
}

function collectCandidates(text: string): { candidates: SummaryCandidate[]; signalCount: number; explicitCv: boolean } {
  const lines = text
    .slice(0, MAX_INPUT_CHARS)
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map(normaliseLine)
    .filter(Boolean)

  let currentCategory: Category | null = null
  let signalCount = 0
  let explicitCv = false
  let order = 0
  const candidates: SummaryCandidate[] = []

  for (const rawLine of lines) {
    const line = removeContactLine(rawLine)
    if (line == null) continue
    if (/\b(?:resume|résumé|curriculum vitae|professional profile)\b/i.test(line)) explicitCv = true

    const inline = inlineSection(line)
    if (inline != null) {
      currentCategory = inline.category
      signalCount += 1
      for (const piece of splitLongLine(inline.value)) {
        candidates.push({ text: piece, category: inline.category, order: order++ })
      }
      continue
    }

    if (/^(?:references?|referees?|personal details|contact|interests?|hobbies|declaration)$/i.test(line)) {
      currentCategory = null
      continue
    }

    const heading = sectionCategory(line)
    if (heading != null) {
      currentCategory = heading
      signalCount += 1
      continue
    }

    if (currentCategory == null) continue
    if (line.length < 3 || /^page\s+\d+(?:\s+of\s+\d+)?$/i.test(line)) continue
    for (const piece of splitLongLine(line)) {
      const candidate = normaliseLine(piece.replace(/^[\-–—•*]+\s*/, ""))
      if (candidate.length >= 3) candidates.push({ text: candidate, category: currentCategory, order: order++ })
    }
  }

  const categoryCounts = new Map<Category, number>()
  const boundedCandidates = candidates.filter(candidate => {
    const count = categoryCounts.get(candidate.category) ?? 0
    if (count >= MAX_CANDIDATES_PER_CATEGORY) return false
    categoryCounts.set(candidate.category, count + 1)
    return true
  }).slice(0, MAX_CANDIDATES)

  return { candidates: boundedCandidates, signalCount, explicitCv }
}

function cosine(left: number[], right: number[]): number | null {
  if (left.length === 0 || left.length !== right.length) return null
  let dot = 0
  let leftNorm = 0
  let rightNorm = 0
  for (let index = 0; index < left.length; index += 1) {
    const a = left[index]
    const b = right[index]
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null
    dot += a * b
    leftNorm += a * a
    rightNorm += b * b
  }
  if (leftNorm === 0 || rightNorm === 0) return null
  return dot / Math.sqrt(leftNorm * rightNorm)
}

function deterministicSelections(candidates: readonly SummaryCandidate[]): Map<Category, SummaryCandidate[]> {
  const result = new Map<Category, SummaryCandidate[]>()
  for (const category of categoryOrder) {
    result.set(category, candidates.filter(candidate => candidate.category === category).slice(0, 2))
  }
  return result
}

async function semanticSelections(
  candidates: readonly SummaryCandidate[],
  embed: (texts: string[]) => Promise<number[][] | null>,
): Promise<Map<Category, SummaryCandidate[]> | null> {
  if (candidates.length === 0) return null
  let vectors: number[][] | null
  try {
    vectors = await embed([
      ...categoryOrder.map(category => categoryPrompts[category]),
      ...candidates.map(candidate => candidate.text),
    ])
  } catch {
    return null
  }
  if (vectors == null || vectors.length !== categoryOrder.length + candidates.length) return null
  if (vectors.some(vector => !Array.isArray(vector) || vector.length === 0 || vector.some(value => !Number.isFinite(value)))) {
    return null
  }

  const result = new Map<Category, SummaryCandidate[]>()
  for (let categoryIndex = 0; categoryIndex < categoryOrder.length; categoryIndex += 1) {
    const category = categoryOrder[categoryIndex]
    const scored = candidates
      .map((candidate, candidateIndex) => ({ candidate, candidateIndex }))
      .filter(({ candidate }) => candidate.category === category)
      .map(({ candidate, candidateIndex }) => {
        const relevance = cosine(vectors[categoryIndex], vectors[categoryOrder.length + candidateIndex])
        return relevance == null
          ? null
          : {
              candidate,
              score: relevance + (candidate.category === category ? 0.2 : 0),
            }
      })
      .filter((value): value is { candidate: SummaryCandidate; score: number } => value != null)
      .sort((left, right) => right.score - left.score || left.candidate.order - right.candidate.order)

    result.set(category, scored.slice(0, 2).map(value => value.candidate))
  }
  return result
}

function compact(value: string): string {
  if (value.length <= MAX_SUMMARY_CHARS) return value
  const cut = value.slice(0, MAX_SUMMARY_CHARS)
  const boundary = cut.lastIndexOf(" ")
  return `${cut.slice(0, boundary > 0 ? boundary : MAX_SUMMARY_CHARS).trimEnd()}…`
}

function renderSelections(selections: Map<Category, SummaryCandidate[]>): string | null {
  const lines: string[] = []
  for (const category of categoryOrder) {
    const selected = selections.get(category) ?? []
    if (selected.length === 0) continue
    const values = selected.map(candidate => candidate.text.replace(/\s+/g, " ").trim()).filter(Boolean)
    if (values.length > 0) lines.push(`${categoryLabels[category]}: ${values.join("; ")}`)
  }
  if (lines.length === 0) return null
  return compact(lines.slice(0, MAX_SUMMARY_LINES).join("\n"))
}

/**
 * Produces a compact extractive summary. Embeddings rank source sentences by
 * relevance to the three CV categories; deterministic section-aware selection
 * remains available when the local embedding model is unavailable.
 */
export async function summarizeText(
  text: string,
  embed: (texts: string[]) => Promise<number[][] | null>,
): Promise<string | null> {
  if (typeof text !== "string" || text.trim().length < 12) return null
  const { candidates, signalCount, explicitCv } = collectCandidates(text)
  if (candidates.length === 0 || (!explicitCv && signalCount < 2)) return null

  const deterministic = deterministicSelections(candidates)
  const semantic = await semanticSelections(candidates, embed)
  const selected = semantic ?? deterministic

  // Semantic ranking can be malformed in a local model edge case. Preserve
  // at least the deterministic section-aware content rather than inventing a
  // summary or returning an empty result.
  for (const category of categoryOrder) {
    if ((selected.get(category) ?? []).length === 0 && (deterministic.get(category) ?? []).length > 0) {
      selected.set(category, deterministic.get(category) ?? [])
    }
  }
  return renderSelections(selected)
}
