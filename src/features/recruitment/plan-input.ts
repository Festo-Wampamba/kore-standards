import { z } from "zod"

const pool = z.string().trim().min(1).max(48).regex(/^[\p{L}\p{N}][\p{L}\p{N} .&+_-]*$/u)
const slot = z.union([z.literal(""), z.iso.datetime({local:true,precision:-1}).refine(s => !s.endsWith("Z"))])
const candidateId = z.string().min(1).max(255)
export const planSchema = z.discriminatedUnion("action", [
  z.strictObject({action:z.literal("summary_consent"), allow:z.enum(["yes","no"])}),
  z.strictObject({action:z.literal("availability"), first:slot, second:slot, third:slot, mail:z.literal("yes").optional()}),
  z.strictObject({action:z.enum(["save_pool","remove_pool"]), candidateId, pool}),
  z.strictObject({action:z.enum(["subscribe","unsubscribe"]), candidateId}),
])
