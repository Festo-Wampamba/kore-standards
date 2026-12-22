// src/app/(job-seeker)/_shared/JobListingDate.tsx
"use client"

import { Badge } from "@/components/ui/badge"
import { differenceInDays } from "date-fns"
import { useSyncExternalStore } from "react"

function subscribe(refresh: () => void) {
  const timer = window.setInterval(refresh, 60_000)
  return () => window.clearInterval(timer)
}

export function JobListingDate({ postedAt }: { postedAt: Date }) {
  const daysSincePosted = useSyncExternalStore(
    subscribe,
    () => differenceInDays(postedAt, Date.now()),
    () => null,
  )

  if (daysSincePosted === null) {
    return <span className="opacity-0">Loading...</span>
  }

  if (daysSincePosted === 0) {
    return <Badge>New</Badge>
  }

  return (
    <span>
      {new Intl.RelativeTimeFormat(undefined, {
        style: "narrow",
        numeric: "always",
      }).format(daysSincePosted, "days")}
    </span>
  )
}