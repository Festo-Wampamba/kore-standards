import { inngest, resumeUploaded } from "../client"
import { summarizeVersion } from "@/features/matching/summary"

export const createResumeSummary = inngest.createFunction(
  { id: "summarize-private-resume", triggers: [resumeUploaded], concurrency: { limit: 2 } },
  async ({ event }) => {
    try {
      return await summarizeVersion(event.data.userId, event.data.key)
    } catch {
      throw new Error("Résumé processing could not complete")
    }
  },
)
