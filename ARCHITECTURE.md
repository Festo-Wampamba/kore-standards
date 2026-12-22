# Architecture and data boundaries

## Current application

Next.js App Router serves the public board and employer dashboard. Clerk supplies session and organization identity. Server actions validate input with Zod and access PostgreSQL through Drizzle. Inngest receives Clerk events. The [schema modules](src/drizzle/schema) and [migration journal](src/drizzle/migrations/meta/_journal.json) describe the database. The [original diagrams](Kore-Diagrams) include planned capabilities. Their AI, administration and verification flows are design proposals.

## Proposed assessment flow

```mermaid
flowchart TD
  R[Recruiter] --> V[KORE employer and vacancy verification]
  V --> J[Published role and versioned criteria]
  J --> A[Application and CV snapshot]
  A --> I[Role-specific AI interview]
  I --> E[Answers and evidence by criterion]
  E --> H[KORE reviewer]
  H --> L[Live interview with KORE]
  A --> H
  L --> F[Feedback or reassessment]
  L --> S[Approved shortlist]
  S --> R
  R --> D[Final interview and decision]
```

Keep discovery, assessment and hiring decisions separate. Search may retrieve published jobs by text and semantic similarity. A search rank cannot serve as an interview score. Save the approved job version, rubric, question set, responses, model version and reviewer reasons per attempt. Do not reuse the existing nullable application rating as a complete assessment history.

Use private CV storage with authorized, time-limited access. Bind each application to the submitted version, even when a candidate later replaces a CV. Keep documents and answers out of event payloads and logs. Record consent, access, retention and deletion rules before collecting interview data. Restrict reviewers to assigned cases and recruiters to approved introductions for their organization.

Background work must tolerate duplicate delivery and partial failure. Use application and attempt identifiers for deduplication. A missing summary or interrupted interview should trigger recovery, never a failing score. Support resumable, low-bandwidth participation and human alternatives.

## Phase 2 access and delivery

- Employers submit business evidence from a listing. KORE verifiers check the organization and vacancy together, record feedback and assign one independent reviewer per approved vacancy. Staff allowlists are server-side Clerk IDs. Clerk membership checks fail closed. Returning a request invalidates its review token, so an old decision cannot approve a revised request.
- Publication requires both approvals and the existing plan and permission checks. A vacancy edit clears approval and returns the role to draft. Vacancies with applications are locked against edits. Opening an additional vacancy preserves the submitted role.
- Assigned reviewers see pending applications for that vacancy. A reasoned decision introduces or declines the candidate. Introductions require a submitted résumé and the live review described below. Recruiters with stage or rating permissions see introduced applicants for their active organization. Each action checks the specific permission. Candidates see their own status, without private review notes.
- Downloads authorize each request against the live assignment or introduction and retrieve the submitted version. No public document URL or résumé content goes into email. Daily job digests use each subscriber’s saved keyword filters. Email is off by default.

## Phase 3 matching

The signed-in search at `/ai-search` accepts a short description or a request to use the caller’s current résumé. The server derives the user ID from Clerk. Queries use POST and personalized responses are private and uncached. Matching reads public, approved vacancies and verified employers. Résumé recommendations also exclude roles the candidate already applied for.

The server ranks by keywords, Ugandan location and job constraints, and local MiniLM sentence similarity. Up to 80 roles receive semantic comparison per query, prioritizing lexical matches and then newer listings. The UI shows up to 12 results with reasons. The in-memory vector cache holds only public vacancy text. No matching score is written to an application, sent to an employer or used to decide whether someone advances. Daily alerts keep their existing explicit keyword preferences.

An upload queues `app/resume.uploaded` with the owner and file key only. A local worker extracts selectable PDF text and chooses relevant excerpts from skills, work experience and education sections. It saves a summary only if the owner and version still match. Replacement clears the previous summary. Duplicate deliveries cannot overwrite a successful result. The résumé page supports manual processing for existing uploads and retry after a failure. An unreadable CV never blocks applying.

## Phase 4 vetting

Each attempt belongs to one application and captures consent, the approved role, the rubric and the model used to order question topics. MiniLM can select follow-up prompts locally. Templates also work when inference fails. Human requests skip written answers. The assigned reviewer sees submitted attempts only. The candidate receives feedback and the overall score. Internal evidence and reasons stay private. Recruiters receive the introduction and an initial one-to-five rating derived from the human score. Subsequent recruiter edits preserve the original interview record.

The interview API derives identity from Clerk, checks independent membership for staff and locks the application during each transition. The latest attempt ID and revision reject competing saves and stale decisions. A live appointment must have started and the reviewer must confirm completion. Three equally weighted 0–4 scores produce a rounded percentage. The reviewer explicitly decides each outcome. Reassessment creates a new human attempt and reopens the case. Deleting the application cascades to attempts. Approve a retention period and deletion procedure before using real interview data.

## Phase 5 employer decisions

The vacancy shortlist and its history use the same active-organization, approval, verification, permission and introduction checks as submitted CV access. Recruiters cannot act on their own applications. The application stage still represents progression. An outstanding appointment is the latest schedule event, superseded by any subsequent event. Ratings are independent of the decision history.

The server converts Kampala wall-clock input to an instant and validates the appointment against server time. Each transition locks the application, compares the submitted version with the latest event, then appends a numbered event and updates the stage in one transaction. The composite key prevents duplicated versions. The actor comes from Clerk. The candidate query returns only the signed-in applicant’s updates, omitting recruiter IDs and KORE’s internal evidence. The application foreign key cascades on deletion, so this history lasts for the lifetime of the application.
