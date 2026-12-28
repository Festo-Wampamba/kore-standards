import type { CandidateAttempt } from "./types"

type Progress = {
  interview: CandidateAttempt["status"] | null
  decision: CandidateAttempt["decision"]
  stage: string
  introduced: Date | null
  approved: Date | null
  verified: Date | null
  interviewTime: Date | null
}

export function assessmentProgress(rows: Progress[], now: Date) {
  const open = rows.filter(row => row.approved && row.verified && !row.introduced && row.stage === "applied")
  const appointments = open.flatMap(row =>
    row.interview === "scheduled" && row.interviewTime && row.interviewTime >= now ? [row.interviewTime] : [])
  return {
    action: open.filter(row => !row.interview || row.interview === "draft" || row.decision === "retry").length,
    waiting: open.filter(row => row.interview === "submitted" || row.interview === "human" ||
      (row.interview === "scheduled" && row.interviewTime && row.interviewTime < now)).length,
    scheduled: appointments.length,
    introduced: rows.filter(row => row.introduced).length,
  }
}
