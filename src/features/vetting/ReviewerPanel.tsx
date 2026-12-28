import { PracticalBrief } from "./PracticalBrief"
import { interviewConsent } from "./types"
import { EvidenceButton } from "./EvidenceButton"
import type { Actor } from "../recruitment/access"
import { reviewerHistory } from "./workflow"
import { ReviewerControls } from "./ReviewerControls"

export async function ReviewerPanel({ a, jobId, candidateId, resume }: {
  a: Actor; jobId: string; candidateId: string; resume: boolean
}) {
  const history = await reviewerHistory(a, jobId, candidateId)
  if (!history.length) return <p>Waiting for an interview submission or a request for a live interview.</p>
  return history.map(({ attempt: row, ready }, index) => <details className="space-y-3 text-sm" key={row.id}
    open={index === 0}>
    <summary className="cursor-pointer font-medium">Attempt {row.version} · {row.decision ?? row.status}</summary>
    <p>{row.role.title} · Approved {row.role.approvedAt.slice(0,10)} · {row.rubricVersion}</p>
    <details><summary>Approved role description</summary><p className="whitespace-pre-wrap break-words">{row.role.description}</p></details>
    {!row.answers.some(Boolean) && <p>Human interview requested. Ask these questions live and accommodate the candidate’s preferred format.</p>}
    {index === 0 && row.consentVersion === interviewConsent && !row.decision && row.answers.some(Boolean) &&
      <EvidenceButton key={row.id + row.updatedAt.getTime()}
        identity={{ jobId, candidateId, attemptId:row.id, revision:row.updatedAt.getTime() }} />}
    {row.questions.map((q,i) => <div key={i} className="space-y-2 whitespace-pre-wrap break-words rounded-md border p-3">
      <strong>{i+1}. {q.criterion}</strong>
      <p>{q.prompt}</p>
      {q.sample && <PracticalBrief sample={q.sample} />}
      {row.answers[i] && <><p>{row.answers[i]}</p><strong>{row.followUps[i]}</strong><p>{row.responses[i]}</p></>}
      <p className="text-muted-foreground">{q.rubric}</p>
      {row.evidence && <p>{row.evidence[i].points}/4 · {row.evidence[i].evidence}</p>}
    </div>)}
    {row.scheduledAt && <p className="whitespace-pre-wrap break-words">{row.scheduledAt.toLocaleString("en-UG",{timeZone:"Africa/Kampala"})} EAT · {row.instructions}</p>}
    {row.decision ? <>
      <p className="break-words">Internal reason · {row.score}% · {row.reason}</p>
      <p className="break-words">Candidate feedback · {row.feedback}</p>
      {index === 0 && <p>Waiting for a new submission.</p>}
    </> : index === 0 && <ReviewerControls key={row.updatedAt.getTime()}
      identity={{jobId,candidateId,attemptId:row.id,revision:row.updatedAt.getTime()}}
      criteria={row.questions.map(q => q.criterion)} resume={resume}
      scheduled={!!row.scheduledAt} ready={ready} />}
  </details>)
}
