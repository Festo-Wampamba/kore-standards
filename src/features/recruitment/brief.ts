import { cosine, embed } from "../matching/embeddings"

export type Source = { name: string | null; evidence: string }
export type Brief = {
  method: "Local AI" | "First passages"
  excerpts: { name: string; text: string }[]
}

// Select a complete passage per reviewer. Never infer a rating or generate claims.
export async function extractBrief(title: string, cards: Source[], encode = embed): Promise<Brief> {
  const groups = cards.slice(0, 6).map(card => ({
    name: card.name || "Panel member",
    lines: card.evidence.split(/(?<=[.!?])\s+|\n+/u).map(s => s.trim()).filter(Boolean).slice(0, 6),
  })).filter(g => g.lines.length)
  const texts = [title + " · observed skills, communication, problem solving and results", ...groups.flatMap(g => g.lines)]
  const vectors = await encode(texts).catch(() => null)
  const semantic = vectors && vectors.length === texts.length && vectors.every(v =>
    v.length > 0 && v.length === vectors[0].length && v.every(Number.isFinite))
  let index = 1
  const excerpts = groups.map(({name, lines}) => {
    let best = -Infinity
    let text = lines[0]
    for (const line of lines) {
      const score = semantic ? cosine(vectors[0], vectors[index++]) : 0
      if (score > best) { text = line; best = score }
    }
    return {name, text: text.length > 360 ? text.slice(0, 359) + "…" : text}
  })
  return { method: semantic ? "Local AI" : "First passages", excerpts }
}
