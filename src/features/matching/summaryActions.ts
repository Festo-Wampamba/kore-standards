"use server"

import { auth } from "@/services/identity/session"
import { revalidatePath } from "next/cache"
import { currentSummary, summarizeVersion } from "./summary"

export async function refreshSummary() {
  const { userId } = await auth()
  if (!userId) return false
  try {
    const resume = await currentSummary(userId)
    if (!resume) return false
    if (!resume.summary) await summarizeVersion(userId, resume.key)
    revalidatePath("/user-settings/resume")
    return true
  } catch {
    return false
  }
}
