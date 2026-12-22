import { maxResumeBytes } from "./resumeLimits"

// Bound streamed bodies as well as uploads with a declared length.
export async function readResumePdf(request: Request) {
  if (request.headers.get("content-type") !== "application/pdf" || !request.body) return
  if (Number(request.headers.get("content-length")) > maxResumeBytes) return
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > maxResumeBytes) {
      await reader.cancel()
      return
    }
    chunks.push(value)
  }
  const pdf = Buffer.concat(chunks, size)
  if (!/^%PDF-(1\.[0-7]|2\.0)[\r\n]/.test(pdf.subarray(0, 10).toString("latin1"))) return
  const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(pdf.subarray(-1024).toString("latin1"))
  if (!trailer) return
  const offset = Number(trailer[1])
  if (offset >= size || !/^(xref\b|\d+\s+\d+\s+obj\b)/.test(pdf.subarray(offset, offset + 64).toString("latin1"))) return
  return pdf
}
