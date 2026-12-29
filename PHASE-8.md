# Phase 8 · AI vetting and talent intelligence

## Uganda staging walkthrough

1. In **My CV**, upload a synthetic text PDF and create the private summary. Review the detected skill mentions. In **AI job search**, compare CV recommendations with free text such as “Hybrid accounting in Kampala paying UGX 2,000,000 per month”. Read **Why this match** to inspect the reasons.
2. Open an approved vacancy that mentions a supported skill. Expand **Prepare for this role**. Compare terms in both texts with terms seen only in the vacancy. The comparison uses the current summary, not a complete skills record. It does not change a submitted CV. Practice prompts are private.
3. Apply with a synthetic CV and cover letter. Open the interview from My applications. Check consent, save a draft, reload and change one answer. Only that answer’s follow-up should reset. Examples from informal work, community projects and family businesses are welcome. Candidates can opt for a human interview.
4. In a separate, assigned reviewer account, open the submitted written attempt and select **Find passages to discuss**. MiniLM retrieves an excerpt for each question from that answer and its follow-up. Keyword search is the offline fallback. Read the full answers before the live interview. A retrieved excerpt is unverified and may miss the most useful evidence. No points or outcomes come from the guide.
5. Schedule in Kampala time. After the live interview, record evidence for each criterion, candidate feedback and an independent decision. Only people cleared for introduction appear in the employer shortlist. Search that list by name or a skill mentioned in a shared cover letter. An absent term may reflect an optional or incomplete letter.
6. Check that the recruiter cannot see private practice topics, interview answers, passages or internal feedback. Test reassessment and a human-only case with separate synthetic applications.

## Validation

Run `pnpm test:db` with Docker, `pnpm lint`, `pnpm typecheck` and `pnpm build`. The disposable database suite includes reviewer assignment, consent, access boundaries, concurrency, matching and administration tests. The local model is installed with `pnpm model:setup`.

Run `pnpm exec tsx --test tests/matching-benchmark.test.ts tests/uganda-pilot.test.ts` for two separate synthetic comparisons. The first compares the application ranker against simple word overlap. The second compares the local semantic model with the application's fallback. They measure job discovery, not candidate quality.

For practitioner calibration, use anonymized paired ratings for one approved role version at a time with `pnpm exec tsx scripts/check-vetting.ts < cases.json`. Supply `roleVersion` and `cases`, each containing two independent three-item arrays named `first` and `second` (integer points 0–4) and a Boolean `panelAdvance`. Review each rater’s disagreements with the panel, criterion gaps and sample sizes. The 80% and 85% references never automatically select or reject applicants.

## Release boundaries

No new database migration, public signup, identity cutover or external inference service is required. Older interview consents remain valid for manual review and do not enable passage retrieval. The guide requires a new written submission under kore-consent-v2. Preserve Clerk and ZITADEL access. The assigned reviewer and verifier workflows currently use Clerk.

Before real interviews, obtain approved consent and retention language, designate independent staff, validate role rubrics with Ugandan practitioners, and test accessibility, intermittent connections and reviewer agreement. Synthetic search fixtures do not establish field accuracy.

## Phase 8.1 — synthetic rehearsal

Run the assessment on the Docker host using the image ID of a built KORE runtime.
The script starts disposable PostgreSQL 16 with no external network, shares only
its loopback network with the runner, mounts the test script read-only and stops
PostgreSQL on exit. It uses synthetic actors directly in the application workflows.
It does not log into Clerk, run a video call or exercise the hosted reviewer UI.

```sh
bash scripts/assessment-pilot.sh "$(docker inspect -f '{{.Image}}' "$KORE_WEB_CONTAINER")"
pnpm exec tsx scripts/check-vetting.ts < tests/fixtures/uganda-calibration-kore-practical-v2.json
pnpm exec tsx --test tests/calibration81.test.ts
```

On the staging VPS, runtime 298c19b passed a hybrid junior accountant exercise
in Entebbe, Wakiso district, at UGX 2,000,000 monthly. A verifier approved the
vacancy and assigned a separate reviewer. The written path retrieved three
source-bound excerpts with local MiniLM. The scripted reviewer advanced that
case (10/12, 83%). The human-only case (5/12, 42%) stayed private after
decline and entered reassessment. Both paths rejected early and duplicate
decisions. The employer saw only the introduction. The fixture simulates the
interview appointment and decision, with no real interviews or CV uploads.

### Reviewer exercise

The separate fixture has 12 invented pairs of scores and six simulated panel
advances. Keep case order fixed because the report uses one-based row numbers.
Do not use these numbers to estimate field accuracy or choose a hiring threshold.

| Criterion | Identical scores | Mean absolute difference (0–4 scale) |
| --- | ---: | ---: |
| Practical judgement | 8/12 | 0.33 |
| Evidence of experience | 3/12 | 0.75 |
| Context and collaboration | 8/12 | 0.33 |

1. Have reviewers independently score the same example. “I used Excel” alone
   gives little evidence. Ask how they matched mobile money receipts, who
   checked exceptions and how they measured a change from ten duplicates to
   eight. Accept savings group and informal work on equal terms.
2. Compare the two scores against the rubric before showing the panel label.
   Discuss case 5 (split at 80%, both below 85% despite panel advance),
   case 11 (split at both references) and case 9 (both above both references
   despite panel hold). Check the panel rationale too. The fixture provides
   labels only, so reviewers should not infer why the panel decided.
3. Examine twoPointGapCases even when total scores agree. Clarify the weakest
   criterion, then independently rescore a fresh set for the same role version.
   Keep initial and repeat results separate. Never change scores to meet a quota.

At 80% the effective minimum is 10/12 (83%) and the two ratings crossed the
reference differently in four cases. At 85% the minimum is 11/12 (92%) with
three splits. The second rater fell below that higher reference in all six
panel advances. Keep both references advisory. Human sign-off still requires
independent practitioners and a separate hosted staff account walkthrough.

## Phase 8.2 — practical assessments and talent intelligence

Open **My applications** for the candidate's private assessment summary. The counters
use the latest attempt per application and separate open tasks, reviews, upcoming
KORE appointments and introductions. Employer interviews are listed separately.
Appointment times use Africa/Kampala.

New interviews use kore-practical-v3. One of three criteria is now a work sample.
The title selects a fictional accounting, software, data, education, customer or
inventory exercise. Other roles use a work plan based on the vacancy. Candidates
can submit plain text, save a draft or request the human route. The same brief is
available for a live discussion. The assigned reviewer scores each criterion from
0 to 4 and records evidence after the interview. No program runs candidate code.

The question snapshot stores the brief, task and checks. Older attempts retain
their original questions. No database migration or change to identity settings
is needed. Keep v2 calibration separate from v3. Before real interviews, have
two reviewers independently score fresh samples for each approved role and
compare with the panel using the Phase 8.1 checklist above.

The **Review desk** at /review separates verifier requests from assigned cases.
Check the vacancy and stage filters, including appointments due in Kampala.
A reviewer must be independent of the employer. The **Talent intelligence**
tab at /admin?tab=intelligence covers published, approved vacancies from
verified employers. Skill counts describe vacancy text, not demonstrated
candidate skills. A fresh reassessment supersedes the earlier submission in
the report. Drafts do not contribute to assessment counts.

Run the isolated rehearsal above to verify that the pending case stays on the
assigned desk, the introduction leaves it and the Wakiso report counts one
pending and one reviewed application. The synthetic actors exercise database
workflows without changing staff appointments or Clerk settings.

## Phase 8.3 — Employer discovery and interview booking

Open **Talent discovery** at `/employer/talent` with an active verified organization
and permission to rate or manage applicants. Search the organization's
introductions by vacancy, district or skill. Each profile belongs to one
approved vacancy. A verified review means the assigned reviewer recorded an
advance decision after a scheduled assessment. It does not certify identity
or every skill on the CV.

Recommendations explain shared skills from the vacancy and submitted cover
letter. Local embeddings can suggest related terms. If unavailable, explicit
matches still work. Check the submitted evidence before deciding. Profiles
without matches remain available. Private assessment notes stay with KORE.

Recruiters with stage permissions can propose a 30-minute appointment in
Kampala time. Candidates can confirm or request another time from Applications.
A change request keeps the slot until the employer reschedules or cancels.
Updates are in-app only. The rehearsal above checks the Entebbe introduction,
recommendation, time change and confirmation. Run `pnpm test:db` for concurrent
bookings, organization isolation and stale responses.

## Phase 8.4 — Interview planning and talent pools

In **My applications**, open an introduction and save up to three suggested
30-minute times in Kampala time. Blank fields withdraw suggestions. A suggestion
does not reserve time. The employer still proposes the appointment and KORE
checks booking conflicts. Invitations needing a response and upcoming bookings
appear above the application list.

In **Talent discovery**, filter by availability or a named pool. Recruiters with
stage permissions can add or remove pool labels on individual introductions.
Pools group profiles across this team's vacancies without granting new access.
The recommended view prioritizes verified introductions with shared skills.
Read the direct and related terms and verify missing evidence in conversation.
No recommendation changes a hiring decision.

Both parties can download an ICS file or open a Google Calendar draft. The file
includes the employer's instructions. Google receives a generic title and time
when the link is opened. These are one-time exports. Replace old entries after
changes and delete them after cancellation.

Email is opt-in per introduction. Set ALERT_FROM_EMAIL, RESEND_API_KEY, APP_URL
and ALERTS_ENABLED=true only after approving a sender. The shared switch also
enables existing job alerts. Sync /api/inngest and check interview-notifications
runs every five minutes. A candidate can enable booking changes and a reminder
in availability. One recruiter can subscribe to replies under the profile's
pool controls. KORE rechecks their permission before sending. Only the latest
state is delivered. Changes older than 24 hours are skipped. Reminders apply
within 24 hours of an active booking. The rehearsal uses an in-memory inbox
and checks access, rescheduling, cancellation and duplicate suppression.

## Phase 8.5 — Live interviews and panel review

1. Schedule a Kampala-time interview in Talent discovery. Once the candidate
   confirms in My applications, both the candidate and the scheduling recruiter
   can open the interview room from their respective timelines. Other panel
   members use Compare candidates. A forwarded link grants no access.
2. The room opens five minutes early and closes at the end of the 30-minute
   booking. Use the written exercise on its own or choose Join video call.
   The recruiter shares one fictional task. The candidate can revise their
   answer. Check the latest version before changing it. KORE does not record
   media. Closing or replacing the appointment deletes its room. The existing
   five-minute interview notification job also removes expired rooms even
   when outbound mail is off.
3. For restricted networks, set KORE_TURN_URL and KORE_TURN_SECRET in the web
   service to match an operator-managed TURN REST relay with temporary
   credentials. KORE_TURN_URL accepts comma-separated transports. See the
   [staging TURN runbook](deploy/turn/README.md). Keep the shared secret
   server-side. KORE_STUN_URL defaults to
   Google's STUN service. Without TURN, direct connections can fail behind
   restrictive NATs. Rehearse from two different networks before enrollment.
4. In Compare candidates, choose a verified employer's approved vacancy.
   Reviewers with rating permission can save their own evidence and three
   scores from 0 to 5 after the appointment begins. Compare the reasoning
   behind differences. Scores never change the hiring stage automatically.
   The recruiter marks the interview complete in its timeline, then confirms
   the final outcome with separate candidate-visible feedback. Finalized
   applications cannot receive further scorecard edits.

The isolated assessment rehearsal exercises room scope and expiry, concurrent
answers, cancellation, two independent reviewers, evidence privacy and the
human hiring decision. It uses synthetic records and sends no messages.
