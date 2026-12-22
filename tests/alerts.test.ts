import assert from "node:assert/strict"
import test from "node:test"
import {
  jobMatchesAlert,
  parseAlertKeywords,
  runDailyAlerts,
  type CandidateAlertRecipient,
  type EmployerAlertRecipient,
  type IntroducedApplicationAlert,
  type PublishedJobAlert,
} from "../src/features/alerts/daily"
import { createResendSender, type AlertEmail, type AlertSender } from "../src/features/alerts/sender"

const now = new Date("2026-12-21T04:00:00.000Z")

class FakeSender implements AlertSender {
  readonly emails: AlertEmail[] = []

  async send(email: AlertEmail) {
    this.emails.push(email)
  }
}

const job = (overrides: Partial<PublishedJobAlert> = {}): PublishedJobAlert => ({
  id: "job-1",
  title: "Senior TypeScript Engineer",
  description: "Build reliable web applications",
  city: "Kampala",
  district: "Central",
  postedAt: new Date("2026-12-20T12:00:00.000Z"),
  ...overrides,
})

const candidate = (overrides: Partial<CandidateAlertRecipient> = {}): CandidateAlertRecipient => ({
  userId: "user-1",
  email: "candidate@example.com",
  name: "Candidate",
  optIn: true,
  aiPrompt: null,
  ...overrides,
})

const employer = (overrides: Partial<EmployerAlertRecipient> = {}): EmployerAlertRecipient => ({
  userId: "employer-1",
  email: "employer@example.com",
  name: "Employer",
  organizationId: "org-1",
  organizationName: "KORE Standards",
  optIn: true,
  minimumRating: null,
  ...overrides,
})

const introduction = (overrides: Partial<IntroducedApplicationAlert> = {}): IntroducedApplicationAlert => ({
  jobListingId: "job-1",
  jobTitle: "Senior TypeScript Engineer",
  organizationId: "org-1",
  organizationName: "KORE Standards",
  introducedAt: new Date("2026-12-20T12:00:00.000Z"),
  rating: 4,
  approvedAt: new Date("2026-12-20T10:00:00.000Z"),
  organizationVerifiedAt: new Date("2026-12-19T10:00:00.000Z"),
  ...overrides,
})

test("alert prompts are comma-separated, trimmed, and matched as substrings", () => {
  assert.deepEqual(parseAlertKeywords(" TypeScript, , Kampala "), ["typescript", "kampala"])
  assert.equal(jobMatchesAlert(job(), "script"), true)
  assert.equal(jobMatchesAlert(job(), "Mbarara"), false)
  assert.equal(jobMatchesAlert(job(), ""), true)
})

test("daily candidate alerts honor opt-in, last-day window, and any prompt keyword", async () => {
  const sender = new FakeSender()
  const result = await runDailyAlerts({
    now,
    sender,
    appUrl: "https://kore.example",
    jobs: [
      job(),
      job({ id: "old", postedAt: new Date("2026-12-19T03:59:59.000Z") }),
      job({ id: "district", title: "Operations Lead", district: "Wakiso" }),
    ],
    candidates: [
      candidate({ aiPrompt: "wakiso, engineer" }),
      candidate({ userId: "off", optIn: false }),
    ],
    employers: [],
    applications: [],
  })

  assert.deepEqual(result, {
    candidateEmails: 1,
    employerEmails: 0,
    skippedUnverifiedMemberships: 0,
  })
  assert.equal(sender.emails.length, 1)
  assert.match(sender.emails[0].text, /Senior TypeScript Engineer/)
  assert.match(sender.emails[0].text, /Operations Lead/)
  assert.doesNotMatch(sender.emails[0].text, /old/)
  assert.match(sender.emails[0].text, /https:\/\/kore\.example\/job-listings\/job-1/)
})

test("daily employer alerts require introduction, rating, approval, verification, and current membership", async () => {
  const sender = new FakeSender()
  const membershipChecks: string[] = []
  const result = await runDailyAlerts({
    now,
    sender,
    appUrl: "https://kore.example",
    jobs: [],
    candidates: [],
    employers: [employer({ minimumRating: 4 }), employer({
      userId: "not-member", email: "not-member@example.com",
    })],
    applications: [
      introduction(),
      introduction({ jobListingId: "unapproved", approvedAt: null }),
      introduction({ jobListingId: "unverified", organizationVerifiedAt: null }),
      introduction({ jobListingId: "low-rated", rating: 3 }),
      introduction({ jobListingId: "old-introduction", introducedAt: new Date("2026-12-19T03:59:59.000Z") }),
    ],
    membershipChecker: async (userId, organizationId) => {
      membershipChecks.push(`${userId}:${organizationId}`)
      return userId !== "not-member"
    },
  })

  assert.deepEqual(result, {
    candidateEmails: 0,
    employerEmails: 1,
    skippedUnverifiedMemberships: 1,
  })
  assert.deepEqual(membershipChecks, ["employer-1:org-1", "not-member:org-1"])
  assert.equal(sender.emails.length, 1)
  assert.match(sender.emails[0].text, /\/employer\/job-listings\/job-1/)
  assert.doesNotMatch(sender.emails[0].text, /low-rated|unapproved|unverified|old-introduction/)
  assert.doesNotMatch(sender.emails[0].text, /user-1|rating\s*[:=]\s*4|applicant name/i)
})

test("daily alerts are disabled when the caller leaves them disabled", async () => {
  const sender = new FakeSender()
  const result = await runDailyAlerts({
    enabled: false,
    now,
    sender,
    jobs: [job()],
    candidates: [candidate()],
    employers: [],
    applications: [],
  })

  assert.deepEqual(result, {
    candidateEmails: 0,
    employerEmails: 0,
    skippedUnverifiedMemberships: 0,
  })
  assert.equal(sender.emails.length, 0)
})

test("missing Resend configuration produces no sent count and no network call", async () => {
  let fetchCalls = 0
  const sender = createResendSender({
    enabled: true,
    fetchImpl: async () => {
      fetchCalls += 1
      return new Response(null, { status: 200 })
    },
    apiKey: "",
    fromEmail: "",
    appUrl: "",
  })
  const result = await runDailyAlerts({
    now,
    sender,
    jobs: [job()],
    candidates: [candidate()],
    employers: [],
    applications: [],
  })

  assert.deepEqual(result, {
    candidateEmails: 0,
    employerEmails: 0,
    skippedUnverifiedMemberships: 0,
  })
  assert.equal(fetchCalls, 0)
})
