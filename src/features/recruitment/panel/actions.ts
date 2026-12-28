"use server"

import { revalidatePath } from "next/cache"
import { actor } from "../access"
import { saveCard } from "./data"
import { panelCardFormSchema } from "./schema"

export type PanelActionState = {
  ok: boolean
  message: string
} | null

export async function savePanelCard(
  _previous: PanelActionState,
  formData: FormData,
): Promise<PanelActionState> {
  const a = await actor()
  if (!a) return { ok: false, message: "Sign in to save a scorecard." }

  const parsed = panelCardFormSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) return { ok: false, message: "Use a score from 0 to 5 and add evidence." }

  const ok = await saveCard(a, parsed.data)
  if (!ok) {
    return {
      ok: false,
      message: "Scorecards open after the interview begins. Check your permission and vacancy access.",
    }
  }
  revalidatePath("/employer/comparison")
  return { ok: true, message: "Scorecard saved for this candidate." }
}
