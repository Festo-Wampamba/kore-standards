import { Inngest, eventType } from "inngest"
import { z } from "zod"

export const inngest = new Inngest({ id: "kore-standards" })

export const applicationCreated = eventType("app/jobListingApplication.created", {
  schema: z.object({ jobListingId: z.uuid(), userId: z.string().min(1) }),
})

export const resumeUploaded = eventType("app/resume.uploaded", {
  schema: z.object({ userId: z.string().min(1), key: z.uuid() }),
})
