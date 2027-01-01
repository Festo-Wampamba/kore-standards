"use server"

import { z } from "zod"
import { actor } from "./access"
import { loadBrief } from "./brief-data"

export async function requestBrief(jobId: string, candidateId: string) {
  const a = await actor()
  if (!a || !z.uuid().safeParse(jobId).success || !z.string().min(1).max(255).safeParse(candidateId).success) return null
  return loadBrief(a,jobId,candidateId)
}
