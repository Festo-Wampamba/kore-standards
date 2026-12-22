import { z } from "zod"

const keywordFilters = z
  .string()
  .max(500, "Use at most 500 characters for job filters.")
  .transform(value => {
    const keywords = value
      .split(",")
      .map(keyword => keyword.trim())
      .filter(Boolean)

    return keywords.length === 0 ? null : keywords.join(", ")
  })

export const userNotificationSettingsSchema = z.object({
  newJobEmailNotifications: z.boolean(),
  aiPrompt: z.preprocess(
    value => (value == null ? "" : value),
    keywordFilters,
  ),
})
