// Run inside the web container. No applicant records or outbound delivery.
import { scanResume } from "../src/features/users/resumeScan"
import { readResumePdf } from "../src/features/users/resumePdf"
import { maxResumeBytes } from "../src/features/users/resumeLimits"
import { embed } from "../src/features/matching/embeddings"
import { extractPdfText } from "../src/features/matching/extract"

function sample() {
  const stream = "BT /F1 12 Tf 60 720 Td (Kampala pilot test) Tj ET"
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ]
  let pdf = "%PDF-1.4\n"
  const offsets = objects.map((object, i) => {
    const offset = pdf.length
    pdf += `${i+1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  pdf += "xref\n0 6\n0000000000 65535 f \n"
  for (const offset of offsets) pdf += String(offset).padStart(10,"0")+" 00000 n \n"
  pdf += "trailer\n<< /Size 6 /Root 1 0 R >>\n"
  const end = `startxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf.padEnd(maxResumeBytes-end.length," ")+end)
}

async function check() {
  const pdf = await readResumePdf(new Request("http://localhost/api/resume",{
    method:"POST",headers:{"Content-Type":"application/pdf"},body:new Uint8Array(sample()),
  }))
  if (!pdf || pdf.length !== maxResumeBytes) throw new Error("PDF size check")
  const result = await scanResume(pdf)
  if (!result.ok || result.status !== "clean") throw new Error("ClamAV")
  if (!(await extractPdfText(pdf))?.includes("Kampala pilot test")) throw new Error("Poppler")
  const vectors = await embed(["Kampala pilot test"])
  if (!vectors?.[0]?.length || !vectors[0].every(Number.isFinite)) throw new Error("MiniLM")
  console.log("Runtime checks passed for 8 MiB PDF validation, ClamAV, Poppler and MiniLM.")
}
check().catch(error=>{
  console.error("Runtime check failed.", ["PDF size check","ClamAV","Poppler","MiniLM"].includes(error.message) ? error.message : "Check dependencies.")
  process.exitCode=1
})
