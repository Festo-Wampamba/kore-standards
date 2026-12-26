import { sameOrigin } from "@/features/operations/origin"
import { after } from "next/server"
import { inngest, resumeUploaded } from "@/services/inngest/client"
import { summarizeVersion } from "@/features/matching/summary"
import { ensureUser } from "@/services/clerk/lib/ensureUser"
import { auth } from "@/services/identity/session"
import { revalidateTag } from "next/cache"
import { getUserResumeIdTag } from "@/features/users/db/cache/userResumes"
import { getResume, saveResume } from "@/features/users/db/resumes"
import { readResumePdf } from "@/features/users/resumePdf"
import { scanResume } from "@/features/users/resumeScan"

function error(status: number, message: string) {
  return Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } })
}

export async function GET() {
  const { userId } = await auth()
  if (!userId) return error(401, "Sign in to download your résumé.")
  const content = await getResume(userId)
  if (!content) return error(404, "No résumé available.")
  return new Response(new Uint8Array(content), { headers: {
    "Content-Type": "application/pdf",
    "Content-Disposition": 'attachment; filename="resume.pdf"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  } })
}

export async function POST(request: Request) {
  const { userId } = await auth()
  if (!userId) return error(401, "Sign in to upload a résumé.")
  if (!sameOrigin(request)) {
    return error(403, "Upload your résumé from the KORE settings page.")
  }
  const content = await readResumePdf(request)
  if (!content) return error(400, "Choose a valid PDF up to 8 MB.")
  const scan = await scanResume(content)
  if (!scan.ok) return error(scan.reason === "infected" || scan.reason === "malformed" ? 400 : 503, scan.message)
  if (!(await ensureUser(userId))) return error(409, "Check your account email and try again.")
  try {
    const key = await saveResume(userId, content)
    after(async () => {
      if (process.env.INNGEST_EVENT_KEY || process.env.INNGEST_DEV === "1") {
        try {
          await inngest.send(resumeUploaded.create({ userId, key }))
          return
        } catch {
          // Local processing remains available when the event service is offline.
        }
      }
      await summarizeVersion(userId, key).catch(() => undefined)
    })
  } catch {
    // Drizzle errors may include bound parameters containing the document.
    return error(503, "Could not save your résumé. Please try again.")
  }
  revalidateTag(getUserResumeIdTag(userId), { expire: 0 })
  return Response.json({ ok: true })
}
