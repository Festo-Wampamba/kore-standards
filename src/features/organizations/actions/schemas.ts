import { z } from "zod"

export const organizationUserSettingsSchema = z.object({
  newApplicationEmailNotification: z.boolean(),
  minimumRating: z.preprocess(
    value => (value === "" || value == null ? null : value),
    z.number().int().min(1).max(5).nullable(),
  ),
})
