import type { Question } from "./questions"

export const interviewConsent = "kore-consent-v2" as const

export type CandidateAttempt = {
  id: string
  version: number
  revision: number
  status: "draft" | "submitted" | "human" | "scheduled" | "reviewed"
  questions: Question[]
  answers: string[]
  followUps: string[]
  responses: string[]
  scheduledAt: string | null
  instructions: string | null
  feedback: string | null
  decision: "advance" | "retry" | "decline" | null
  score: number | null
  model: string
}

export type CriterionResult = { points: number; evidence: string }
