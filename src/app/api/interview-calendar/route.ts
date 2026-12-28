import { actor } from "@/features/recruitment/access"
import { buildInterviewCalendar, interviewCalendarBooking } from "@/features/recruitment/calendar"

export const runtime = "nodejs"

function reply(body: string, status: number, headers: Record<string, string> = {}) {
  return new Response(body, { status, headers: {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    ...headers,
  } })
}

function invalidParameter(value: string | null): value is null {
  return value == null || value.length === 0 || value.length > 255 || /[\u0000-\u001f\u007f]/.test(value)
}

function invalidUuid(value: string): boolean {
  return !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export async function GET(request: Request) {
  const url = new URL(request.url)
  const jobId = url.searchParams.get("jobId")
  const candidateId = url.searchParams.get("candidateId")
  if (invalidParameter(jobId) || invalidParameter(candidateId) || invalidUuid(jobId)) {
    return reply("Invalid calendar request.", 400, { "Content-Type": "text/plain; charset=utf-8" })
  }

  const a = await actor()
  if (!a) return reply("Sign in to download this calendar event.", 401, { "Content-Type": "text/plain; charset=utf-8" })

  try {
    const booking = await interviewCalendarBooking(a, jobId, candidateId)
    // Do not distinguish an unauthorized booking from a booking that no
    // longer exists; both are deliberately an unobservable calendar resource.
    if (!booking) return reply("Calendar event unavailable.", 404, { "Content-Type": "text/plain; charset=utf-8" })
    const calendar = buildInterviewCalendar(booking)
    return reply(calendar, 200, {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'attachment; filename="kore-interview.ics"',
    })
  } catch {
    // Never log database errors or echo event instructions in a response.
    return reply("Calendar service unavailable.", 503, { "Content-Type": "text/plain; charset=utf-8" })
  }
}
