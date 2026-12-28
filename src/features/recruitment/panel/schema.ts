import { z } from "zod"

export const panelRecommendations = ["advance", "discuss", "decline"] as const
export type PanelRecommendation = (typeof panelRecommendations)[number]

const score = z.number().int().min(0).max(5)

/**
 * The scorecard is deliberately small and explicit. It stores evidence and a
 * reviewer's recommendation, but it is not a hiring decision and it never
 * changes an application stage by itself.
 */
export const panelCardSchema = z.object({
  jobListingId: z.string().trim().min(1).max(255),
  userId: z.string().trim().min(1).max(255),
  technical: score,
  communication: score,
  problemSolving: score,
  evidence: z.string().trim().min(1).max(4000),
  recommendation: z.enum(panelRecommendations),
}).strict()

export type PanelCardInput = z.infer<typeof panelCardSchema>

const formScore = z.string().regex(/^[0-5]$/u).transform(Number)

/** Parse native form controls without allowing arbitrary fields to widen scope. */
export const panelCardFormSchema = z.object({
  jobListingId: z.string().trim().min(1).max(255),
  userId: z.string().trim().min(1).max(255),
  technical: formScore,
  communication: formScore,
  problemSolving: formScore,
  evidence: z.string().trim().min(1).max(4000),
  recommendation: z.enum(panelRecommendations),
}).strict()
