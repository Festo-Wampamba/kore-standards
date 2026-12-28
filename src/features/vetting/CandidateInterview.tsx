"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { candidateGuidance } from "./guidance"
import { PracticalBrief } from "./PracticalBrief"
import { interviewConsent, type CandidateAttempt } from "./types"

type InterviewAction = "start" | "human" | "save" | "submit" | "reassess"

type InterviewReply = {
  ok?: boolean
  attempt?: CandidateAttempt
  error?: string
  message?: string
}

type CandidateInterviewProps = {
  jobId: string
  attempt: CandidateAttempt | null
  history: CandidateAttempt[]
}

const statusLabels: Record<CandidateAttempt["status"], string> = {
  draft: "Draft",
  submitted: "Submitted",
  human: "Human review requested",
  scheduled: "Interview scheduled",
  reviewed: "Reviewed",
}

function fixedValues(values: readonly string[]): string[] {
  return Array.from({ length: 3 }, (_, index) => values[index] ?? "")
}

function answerValues(value: CandidateAttempt | null): string[] {
  return value == null ? fixedValues([]) : fixedValues(value.answers)
}

function responseValues(value: CandidateAttempt | null): string[] {
  return value == null ? fixedValues([]) : fixedValues(value.responses)
}

function sameValues(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index])
}

function formatUgandaTime(value: string | null): string | null {
  if (value == null) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return `${new Intl.DateTimeFormat("en-UG", {
    dateStyle: "full",
    timeStyle: "short",
    timeZone: "Africa/Kampala",
  }).format(date)} (Uganda time)`
}

function replyError(reply: InterviewReply, fallback: string): string {
  return reply.error?.trim() || reply.message?.trim() || fallback
}

function successMessage(action: InterviewAction): string {
  switch (action) {
    case "start": return "Your local AI interview is ready. Review each question before answering."
    case "human": return "Your request for a human interview has been recorded. KORE will provide the next instructions."
    case "save": return "Draft saved. Follow-up questions were refreshed from your answer content."
    case "submit": return "Interview submitted. Your responses will be reviewed by assigned KORE staff."
    case "reassess": return "Reassessment requested. Assigned KORE staff will review the next step."
  }
}

export function CandidateInterview({ jobId, attempt, history }: CandidateInterviewProps) {
  const router = useRouter()
  const [currentAttempt, setCurrentAttempt] = useState<CandidateAttempt | null>(attempt)
  const initialAnswers = answerValues(attempt)
  const initialResponses = responseValues(attempt)
  const [answers, setAnswers] = useState<string[]>(initialAnswers)
  const [responses, setResponses] = useState<string[]>(initialResponses)
  const [savedAnswers, setSavedAnswers] = useState<string[]>(initialAnswers)
  const [consent, setConsent] = useState(false)
  const [busyAction, setBusyAction] = useState<InterviewAction | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const isBusy = busyAction != null
  const isDraft = currentAttempt?.status === "draft"
  const answersAreSaved = sameValues(answers, savedAnswers)
  const allAnswersComplete = currentAttempt != null && currentAttempt.questions.every((_, index) =>
    (answers[index] ?? "").trim().length > 0,
  )
  const allFollowUpsComplete = currentAttempt != null && currentAttempt.followUps.every((followUp, index) =>
    followUp.trim().length > 0 && (responses[index] ?? "").trim().length > 0,
  )
  const canSubmit = isDraft && answersAreSaved && allAnswersComplete && allFollowUpsComplete

  const canRetry = currentAttempt?.decision === "retry"
  const canReassess = currentAttempt?.decision === "decline"
  const retryAttemptId = canRetry ? currentAttempt.id : undefined
  const scheduledTime = formatUgandaTime(currentAttempt?.scheduledAt ?? null)
  const pastAttempts = history.filter(value => value.id !== currentAttempt?.id)

  async function postAction(
    action: InterviewAction,
    options: {
      attemptId?: string
      revision?: number
      includeDraft?: boolean
      requiresConsent?: boolean
    } = {},
  ) {
    setBusyAction(action)
    setError(null)
    setNotice(null)

    const body: Record<string, unknown> = { jobId, action }
    if (options.attemptId != null) body.attemptId = options.attemptId
    if (options.revision != null) body.revision = options.revision
    if (options.requiresConsent) {
      body.consent = true
      body.consentVersion = interviewConsent
    }
    if (options.includeDraft) {
      body.answers = fixedValues(answers)
      body.responses = fixedValues(responses)
    }

    try {
      const response = await fetch("/api/interviews", {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
      const reply = await response.json().catch(() => ({})) as InterviewReply
      if (!response.ok || reply.ok === false) {
        throw new Error(replyError(reply, "We could not update your interview. Please try again."))
      }

      if (reply.attempt != null) {
        const nextAnswers = answerValues(reply.attempt)
        const nextResponses = responseValues(reply.attempt)
        setCurrentAttempt(reply.attempt)
        setAnswers(nextAnswers)
        setResponses(nextResponses)
        setSavedAnswers(nextAnswers)
      }
      setConsent(false)
      setNotice(successMessage(action))
      router.refresh()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "We could not update your interview. Please try again.")
    } finally {
      setBusyAction(null)
    }
  }

  function updateAnswer(index: number, value: string) {
    setAnswers(previous => {
      const next = [...previous]
      next[index] = value
      return next
    })
  }

  function updateResponse(index: number, value: string) {
    setResponses(previous => {
      const next = [...previous]
      next[index] = value
      return next
    })
  }

  function submitInterview() {
    if (!isDraft || currentAttempt == null) return
    if (!allAnswersComplete) {
      setError("Answer every interview question before submitting.")
      return
    }
    if (!answersAreSaved) {
      setError("Save your latest answers before submitting.")
      return
    }
    if (!allFollowUpsComplete) {
      setError("Answer every follow-up question before submitting.")
      return
    }
    void postAction("submit", {
      attemptId: currentAttempt.id,
      revision: currentAttempt.revision,
      includeDraft: true,
    })
  }

  return (
    <section className="mx-auto w-full max-w-4xl space-y-6" aria-labelledby="candidate-interview-title">
      <header className="space-y-2">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-medium text-primary">KORE candidate interview</p>
            <h2 id="candidate-interview-title" className="text-2xl font-semibold tracking-tight">Show how you work</h2>
          </div>
          {currentAttempt != null && (
            <span className="w-fit rounded-full border px-3 py-1 text-sm font-medium" role="status">
              {statusLabels[currentAttempt.status]}
            </span>
          )}
        </div>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Your answers are reviewed only by assigned KORE staff. They are stored until the application
          or your account is deleted. Local AI can ask questions, but it does not make automated decisions.
        </p>
        <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Do not include personal or sensitive information in your answers. Focus on your work, skills,
          and decisions relevant to this role.
        </p>
      </header>

      {error != null && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive" role="alert" aria-live="assertive">
          {error}
        </div>
      )}
      {notice != null && (
        <div className="rounded-md border border-primary/30 bg-primary/5 p-3 text-sm" role="status" aria-live="polite">
          {notice}
        </div>
      )}

      <section className="rounded-xl border bg-muted/20 p-5" aria-labelledby="interview-guidance-title">
        <h2 id="interview-guidance-title" className="text-lg font-semibold">How to give useful evidence</h2>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>Use one clear situation, explain what you personally did, and describe what changed or what you learned.</li>
          <li>Examples from paid or informal work, volunteering, study, community work, or a family enterprise are welcome. A formal job title is not required.</li>
          <li>Use approximate measures when exact figures are unavailable. Never include names, contact details, identity numbers, health information, or other sensitive details.</li>
          <li>Reviewers focus on relevant decisions and evidence. Accent, English style, employer prestige, district, device, connectivity, disability, gender, and work history shape are not scored.</li>
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">
          Local AI can tailor a follow-up to what you wrote, but it does not score or decide your application. You can request an accessible human interview at any time.
        </p>
      </section>

      {currentAttempt == null && (
        <section className="space-y-5 rounded-xl border p-5" aria-labelledby="interview-choice-title">
          <div className="space-y-1">
            <h2 id="interview-choice-title" className="text-lg font-semibold">Choose an interview path</h2>
            <p className="text-sm text-muted-foreground">
              Complete a practical task and two questions at your own pace, or discuss them in an accessible human interview. No extra uploads are needed.
            </p>
          </div>
          <ConsentBlock consent={consent} disabled={isBusy} onChange={setConsent} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Button
              type="button"
              disabled={isBusy || !consent}
              onClick={() => void postAction("start", { attemptId: retryAttemptId, requiresConsent: true })}
            >
              {busyAction === "start" ? "Starting…" : "Start local AI interview"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isBusy || !consent}
              onClick={() => void postAction("human", { attemptId: retryAttemptId, requiresConsent: true })}
            >
              {busyAction === "human" ? "Requesting…" : "Request a human interview"}
            </Button>
          </div>
        </section>
      )}

      {currentAttempt?.status === "draft" && (
        <DraftInterview
          attempt={currentAttempt}
          answers={answers}
          responses={responses}
          consent={consent}
          isBusy={isBusy}
          busyAction={busyAction}
          answersAreSaved={answersAreSaved}
          allFollowUpsComplete={allFollowUpsComplete}
          canSubmit={canSubmit}
          onAnswer={updateAnswer}
          onResponse={updateResponse}
          onConsent={setConsent}
          onSave={() => void postAction("save", {
            attemptId: currentAttempt.id,
            revision: currentAttempt.revision,
            includeDraft: true,
          })}
          onSubmit={submitInterview}
          onHuman={() => void postAction("human", {
            attemptId: currentAttempt.id,
            revision: currentAttempt.revision,
            requiresConsent: true,
          })}
        />
      )}

      {currentAttempt != null && currentAttempt.status !== "draft" && (
        <InterviewStatus attempt={currentAttempt} scheduledTime={scheduledTime} />
      )}

      {(canRetry || canReassess) && (
        <NextStepPanel
          consent={consent}
          disabled={isBusy}
          busyAction={busyAction}
          canRetry={canRetry}
          canReassess={canReassess}
          retryAttemptId={retryAttemptId}
          declinedAttemptId={currentAttempt?.id}
          onConsent={setConsent}
          onStart={() => void postAction("start", { attemptId: retryAttemptId, requiresConsent: true })}
          onHuman={() => void postAction("human", { attemptId: retryAttemptId, requiresConsent: true })}
          onReassess={() => void postAction("reassess", { attemptId: currentAttempt?.id, requiresConsent: true })}
        />
      )}

      {pastAttempts.length > 0 && (
        <details className="rounded-xl border p-5">
          <summary className="cursor-pointer font-semibold">Past attempts ({pastAttempts.length})</summary>
          <div className="mt-4 space-y-3">
            {pastAttempts.map(previous => (
              <article key={previous.id} className="rounded-lg border p-4 text-sm">
                <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                  <h2 className="font-medium">Attempt {previous.version}</h2>
                  <span className="text-muted-foreground">{statusLabels[previous.status]}</span>
                </div>
                {previous.decision != null && <p className="mt-2">Decision: {previous.decision}</p>}
                {previous.score != null && <p>Score: {previous.score}%</p>}
                {previous.feedback != null && <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{previous.feedback}</p>}
              </article>
            ))}
          </div>
        </details>
      )}
    </section>
  )
}

function ConsentBlock({
  consent,
  disabled,
  onChange,
  compact = false,
}: {
  consent: boolean
  disabled: boolean
  onChange: (value: boolean) => void
  compact?: boolean
}) {
  return (
    <div className="rounded-lg border bg-muted/30 p-4">
      <label className="flex items-start gap-3 text-sm">
        <input
          type="checkbox"
          checked={consent}
          onChange={event => onChange(event.target.checked)}
          disabled={disabled}
          className="mt-1 size-4 accent-primary"
          aria-describedby="interview-consent-help"
        />
        <span className="font-medium">I consent to this interview route and understand how my responses are handled.</span>
      </label>
      <p id="interview-consent-help" className="mt-2 pl-7 text-sm text-muted-foreground">
        {compact ? "I understand my written draft will be deleted." : "Consent is required before starting an AI or human interview."}{" "}
        Local software selects questions and can highlight passages from submitted answers for your assigned KORE reviewer.
        The reviewer decides after a live interview. Employers cannot see your interview answers.
      </p>
    </div>
  )
}

type DraftInterviewProps = {
  attempt: CandidateAttempt
  answers: string[]
  responses: string[]
  consent: boolean
  isBusy: boolean
  busyAction: InterviewAction | null
  answersAreSaved: boolean
  allFollowUpsComplete: boolean
  canSubmit: boolean
  onAnswer: (index: number, value: string) => void
  onResponse: (index: number, value: string) => void
  onConsent: (value: boolean) => void
  onSave: () => void
  onSubmit: () => void
  onHuman: () => void
}

function DraftInterview({
  attempt,
  answers,
  responses,
  consent,
  isBusy,
  busyAction,
  answersAreSaved,
  allFollowUpsComplete,
  canSubmit,
  onAnswer,
  onResponse,
  onConsent,
  onSave,
  onSubmit,
  onHuman,
}: DraftInterviewProps) {
  return (
    <section className="space-y-6" aria-labelledby="draft-interview-title">
      <div className="rounded-xl border p-5">
        <div className="mb-5 space-y-1">
          <h2 id="draft-interview-title" className="text-lg font-semibold">Interview questions</h2>
          <p className="text-sm text-muted-foreground">
            Answer in your own words. Save a draft to generate follow-up questions from nonblank answers.
          </p>
        </div>
        <div className="space-y-5">
          {attempt.questions.map((question, index) => {
            const answerId = `interview-answer-${index}`
            const rubricId = `${answerId}-rubric`
            const guidanceId = `${answerId}-guidance`
            const guidance = candidateGuidance(question)
            return (
              <fieldset key={`${question.criterion}-${index}`} className="space-y-3 rounded-lg border p-4">
                <legend className="px-1 text-base font-medium">{index + 1}. {question.criterion}</legend>
                <p className="text-sm">{question.prompt}</p>
                {question.sample && <PracticalBrief sample={question.sample} />}
                <details className="text-sm text-muted-foreground">
                  <summary className="cursor-pointer font-medium">How to approach this question</summary>
                  <ul id={guidanceId} className="mt-2 list-disc space-y-1 pl-5">
                    {guidance.map(item => <li key={item}>{item}</li>)}
                  </ul>
                </details>
                <details className="text-sm text-muted-foreground">
                  <summary className="cursor-pointer font-medium">What this question looks for</summary>
                  <p id={rubricId} className="mt-2 whitespace-pre-wrap">{question.rubric}</p>
                </details>
                <label htmlFor={answerId} className="block text-sm font-medium">{question.sample ? "Your work sample" : `Your answer to question ${index + 1}`}</label>
                <Textarea
                  id={answerId}
                  value={answers[index] ?? ""}
                  onChange={event => onAnswer(index, event.target.value)}
                  disabled={isBusy}
                  rows={5}
                  maxLength={3_000}
                  aria-describedby={`${rubricId} ${guidanceId}`}
                  placeholder={question.sample ? "Write your response here. Include your checks and assumptions." : "Describe the situation, your actions, and what you learned."}
                />
              </fieldset>
            )
          })}
        </div>
      </div>

      {attempt.followUps.some(Boolean) && (
        <div className="rounded-xl border p-5" aria-labelledby="follow-up-title">
          <div className="mb-5 space-y-1">
            <h2 id="follow-up-title" className="text-lg font-semibold">Follow-up questions</h2>
            <p className="text-sm text-muted-foreground">
              These questions use the evidence in your saved answer to ask for one useful detail. They do not score or decide your application. Changing a main answer replaces its follow-up and clears that response when you save.
            </p>
          </div>
          <div className="space-y-5">
            {attempt.followUps.map((followUp, index) => followUp && (answers[index] ?? "").trim() === (attempt.answers[index] ?? "") ? (
              <div key={`${followUp}-${index}`} className="space-y-2">
                <label htmlFor={`interview-response-${index}`} className="block text-sm font-medium">
                  {index + 1}. {followUp}
                </label>
                <Textarea
                  id={`interview-response-${index}`}
                  value={responses[index] ?? ""}
                  onChange={event => onResponse(index, event.target.value)}
                  disabled={isBusy}
                  rows={4}
                  maxLength={1_500}
                />
              </div>
            ) : null)}
          </div>
        </div>
      )}

      <div className="space-y-4 rounded-xl border p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Button type="button" variant="outline" disabled={isBusy} onClick={onSave}>
            {busyAction === "save" ? "Saving…" : "Save draft"}
          </Button>
          <Button type="button" disabled={isBusy || !canSubmit} onClick={onSubmit}>
            {busyAction === "submit" ? "Submitting…" : "Submit interview"}
          </Button>
        </div>
        {!answersAreSaved && (
          <p className="text-sm text-muted-foreground" role="status">
            Save your changes before submitting. Check for updated follow-up questions after saving.
          </p>
        )}
        {answersAreSaved && !allFollowUpsComplete && attempt.followUps.some(Boolean) && (
          <p className="text-sm text-muted-foreground" role="status">
            Answer every saved follow-up question before submitting your interview.
          </p>
        )}
        <div className="space-y-4 border-t pt-4">
          <div>
            <h3 className="font-medium">Prefer a human interview?</h3>
            <p className="text-sm text-muted-foreground">
              Switching to a live interview permanently clears this written draft, including saved answers. Copy anything you want to keep before switching.
            </p>
          </div>
          <ConsentBlock consent={consent} disabled={isBusy} onChange={onConsent} compact />
          <Button type="button" variant="outline" disabled={isBusy || !consent} onClick={onHuman}>
            {busyAction === "human" ? "Requesting…" : "Request human interview instead"}
          </Button>
        </div>
      </div>
    </section>
  )
}

function InterviewStatus({
  attempt,
  scheduledTime,
}: {
  attempt: CandidateAttempt
  scheduledTime: string | null
}) {
  return (
    <section className="space-y-4 rounded-xl border p-5" aria-labelledby="interview-status-title">
      <h2 id="interview-status-title" className="text-lg font-semibold">Interview status</h2>
      {attempt.questions[0]?.sample && <details className="space-y-3">
        <summary className="cursor-pointer font-medium">Review the practical task</summary>
        <p className="my-2 text-sm">{attempt.questions[0].prompt}</p>
        <PracticalBrief sample={attempt.questions[0].sample} />
        {attempt.answers[0] && <p className="mt-3 whitespace-pre-wrap break-words text-sm"><strong>Your work sample</strong>{"\n"}{attempt.answers[0]}</p>}
      </details>}
      {attempt.status === "submitted" && (
        <p className="text-sm text-muted-foreground">Your saved answers are waiting for review by assigned KORE staff.</p>
      )}
      {attempt.status === "human" && (
        <p className="text-sm text-muted-foreground">
          KORE has your request for an accessible human interview. Scheduling instructions will appear here when available.
        </p>
      )}
      {attempt.status === "scheduled" && (
        <p className="text-sm text-muted-foreground">
          Your interview is scheduled. Use the Uganda time shown below and follow KORE&apos;s instructions.
        </p>
      )}
      {attempt.status === "reviewed" && (
        <div className="space-y-3 text-sm">
          <p>Decision: <span className="font-medium">{attempt.decision ?? "Not recorded"}</span></p>
          {attempt.score != null && <p>Score: <span className="font-medium">{attempt.score}%</span></p>}
          {attempt.feedback != null && (
            <div>
              <h3 className="font-medium">Feedback</h3>
              <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{attempt.feedback}</p>
            </div>
          )}
          {attempt.decision === "advance" && (
            <p className="rounded-md border border-primary/30 bg-primary/5 p-3">
              You have advanced from this interview. This decision is made by assigned KORE reviewers, not automated software.
            </p>
          )}
          {attempt.decision === "decline" && (
            <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3">
              You may request human reassessment below. A prior decline is not an automated decision.
            </p>
          )}
        </div>
      )}
      {scheduledTime != null && (
        <div className="rounded-md bg-muted/40 p-3 text-sm">
          <p className="font-medium">Scheduled time</p>
          <p className="mt-1 text-muted-foreground">{scheduledTime}</p>
        </div>
      )}
      {attempt.instructions != null && (
        <div className="rounded-md bg-muted/40 p-3 text-sm">
          <p className="font-medium">Instructions</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-muted-foreground">{attempt.instructions}</p>
        </div>
      )}
    </section>
  )
}

function NextStepPanel({
  consent,
  disabled,
  busyAction,
  canRetry,
  canReassess,
  retryAttemptId,
  declinedAttemptId,
  onConsent,
  onStart,
  onHuman,
  onReassess,
}: {
  consent: boolean
  disabled: boolean
  busyAction: InterviewAction | null
  canRetry: boolean
  canReassess: boolean
  retryAttemptId?: string
  declinedAttemptId?: string
  onConsent: (value: boolean) => void
  onStart: () => void
  onHuman: () => void
  onReassess: () => void
}) {
  return (
    <section className="space-y-5 rounded-xl border p-5" aria-labelledby="next-interview-step-title">
      <div className="space-y-1">
        <h2 id="next-interview-step-title" className="text-lg font-semibold">Choose your next step</h2>
        <p className="text-sm text-muted-foreground">
          Retry routes create a fresh attempt. Reassessment after a decline creates a human route for assigned KORE review.
        </p>
      </div>
      <ConsentBlock consent={consent} disabled={disabled} onChange={onConsent} />
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {canRetry && retryAttemptId != null && (
          <>
            <Button type="button" disabled={disabled || !consent} onClick={onStart}>
              {busyAction === "start" ? "Starting…" : "Retry with local AI"}
            </Button>
            <Button type="button" variant="outline" disabled={disabled || !consent} onClick={onHuman}>
              {busyAction === "human" ? "Requesting…" : "Retry with a human"}
            </Button>
          </>
        )}
        {canReassess && declinedAttemptId != null && (
          <Button type="button" variant="outline" disabled={disabled || !consent} onClick={onReassess}>
            {busyAction === "reassess" ? "Requesting…" : "Request human reassessment"}
          </Button>
        )}
      </div>
    </section>
  )
}
