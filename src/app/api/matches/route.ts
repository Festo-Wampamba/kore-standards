import { sameOrigin } from "@/features/operations/origin"
import { auth } from "@/services/identity/session"
import { findMatches, searchInput } from "@/features/matching/search"

export async function POST(request: Request) {
  const reply = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } })
  const { userId } = await auth()
  if (!userId) return reply({ error: "Sign in to search." }, 401)
  if (!sameOrigin(request)) return reply({ error: "Invalid origin." }, 403)
  if (Number(request.headers.get("content-length")) > 4096) return reply({ error: "Search too long." }, 413)
  const parsed = searchInput.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return reply({ error: "Describe the job in 2–600 characters." }, 400)
  const result = await findMatches(userId, parsed.data)
  return result ? reply(result) : reply({ error: "Create your résumé summary in My résumé first." }, 409)
}
