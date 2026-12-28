import { z } from "zod"
import { interviewConsent, type CriterionResult } from "./types"

const jobId = z.uuid()
const attemptId = z.uuid()
const revision = z.number().int().nonnegative()
const consent = { consent: z.literal(true), consentVersion: z.literal(interviewConsent).optional() }
const fields = z.array(z.string().max(3000)).length(3)
const responses = z.array(z.string().max(1500)).length(3)
const draft = { jobId, attemptId, revision, answers: fields, responses }

export const candidateInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("start"), jobId, ...consent, attemptId: attemptId.optional() }),
  z.strictObject({ action: z.literal("human"), jobId, ...consent, attemptId: attemptId.optional(), revision: revision.optional() }),
  z.strictObject({ action: z.literal("reassess"), jobId, ...consent, attemptId }),
  z.strictObject({ action: z.literal("save"), ...draft }),
  z.strictObject({ action: z.literal("submit"), ...draft }),
])
const note = z.string().trim().min(10).max(1500)
const reviewer = { jobId, attemptId, revision, candidateId: z.string().min(1).max(255) }
export const prepareInput = z.strictObject({ action: z.literal("prepare"), ...reviewer })
export const reviewInput = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("schedule"), ...reviewer, scheduledAt: z.iso.datetime(), instructions: note }),
  z.strictObject({ action: z.literal("review"), ...reviewer,
    decision: z.enum(["advance", "retry", "decline"]), reason: note, feedback: note,
    liveConfirmed: z.literal(true),
    evidence: z.array(z.strictObject({ points: z.number().int().min(0).max(4), evidence: note })).length(3),
  }),
])
export type CandidateInput = z.infer<typeof candidateInput>
export type ReviewInput = z.infer<typeof reviewInput>

// Report benchmarks for calibration only. They never select a decision.
export function scoreCard(results: CriterionResult[]) {
  const score = Math.round(100 * results.reduce((sum, row) => sum + row.points, 0) / (4 * results.length))
  return { score, meets80: score >= 80, meets85: score >= 85 }
}
