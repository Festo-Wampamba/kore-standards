"use client"

import { useTransition, type ReactNode } from "react"
import { toast } from "sonner"
import { recruitmentAction } from "./actions"

export function ReviewForm({ id, children }: { id: string, children: ReactNode }) {
  const [pending, start] = useTransition()
  return <form onSubmit={event => {
    event.preventDefault()
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter)
    start(async () => {
      try {
        const message = await recruitmentAction(id, data)
        if (message) toast.error(message)
        else toast.success("Changes saved.")
      } catch {
        toast.error("Could not save your changes. Please try again.")
      }
    })
  }}>
    <fieldset disabled={pending} className="flex flex-wrap items-center gap-3 disabled:opacity-60">
      {children}
    </fieldset>
  </form>
}
