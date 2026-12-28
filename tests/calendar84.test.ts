import assert from "node:assert/strict"
import test from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import {
  buildInterviewCalendar,
  escapeIcsText,
  foldIcsLine,
  googleCalendarUrl,
  interviewCalendarEnd,
  interviewCalendarUid,
} from "../src/features/recruitment/calendar"
import { CalendarLinks } from "../src/features/recruitment/CalendarLinks"

const start = new Date("2099-01-18T06:30:00.000Z")

test("calendar text escapes line injection and preserves UTF-8 folding", () => {
  assert.equal(escapeIcsText("a,b;c\\d\nnext"), "a\\,b\\;c\\\\d\\nnext")
  const folded = foldIcsLine("SUMMARY:" + "é".repeat(80))
  assert.ok(folded.split("\r\n").every((line, index) => {
    const bytes = new TextEncoder().encode(line).length
    return bytes <= 75 && (index === 0 || line.startsWith(" "))
  }))
  assert.doesNotMatch(folded, /[^\r\n]\n[^ ]/)
})

test("calendar UID is stable and sequence advances independently", () => {
  const first = buildInterviewCalendar({
    jobId: "job-1", candidateId: "candidate-1", title: "Accountant",
    scheduledAt: start, version: 3, instructions: "Bring a notebook.",
  })
  const second = buildInterviewCalendar({
    jobId: "job-1", candidateId: "candidate-1", title: "Accountant",
    scheduledAt: new Date("2099-01-18T07:00:00.000Z"), version: 4, instructions: "Bring a notebook.",
  })
  assert.match(first, /UID:[0-9a-f]{32}@calendar\.kore-standards\r\n/)
  assert.match(first, /SEQUENCE:3\r\n/)
  assert.match(second, /SEQUENCE:4\r\n/)
  assert.equal(first.match(/UID:[^\r\n]+/)?.[0], second.match(/UID:[^\r\n]+/)?.[0])
  assert.match(first, /DTSTART:20990118T063000Z\r\n/)
  assert.match(first, /DTEND:20990118T070000Z\r\n/)
  assert.doesNotMatch(first, /candidate-1|job-1/)
})

test("Google template and links use EAT and encoded IDs", () => {
  const google = googleCalendarUrl({ scheduledAt: start, title: "Interview · Accountant" })
  const parsed = new URL(google)
  assert.equal(parsed.origin, "https://calendar.google.com")
  assert.equal(parsed.searchParams.get("action"), "TEMPLATE")
  assert.equal(parsed.searchParams.get("dates"), "20990118T063000Z/20990118T070000Z")
  assert.equal(parsed.searchParams.get("ctz"), "Africa/Kampala")
  const html = renderToStaticMarkup(createElement(CalendarLinks, {
    jobId: "job/1", candidateId: "candidate 1", scheduledAt: start,
  }))
  assert.match(html, /href="\/api\/interview-calendar\?jobId=job%2F1&amp;candidateId=candidate%201"/)
  assert.match(html, /download="kore-interview\.ics"/)
  assert.match(html, /calendar\.google\.com\/calendar\/render/)
})

test("calendar end is the workflow's 30-minute window", () => {
  assert.equal(interviewCalendarEnd(start).toISOString(), "2099-01-18T07:00:00.000Z")
  assert.equal(interviewCalendarUid("job-1", "candidate-1"), interviewCalendarUid("job-1", "candidate-1"))
  assert.notEqual(interviewCalendarUid("job-1", "candidate-1"), interviewCalendarUid("job-2", "candidate-1"))
})
