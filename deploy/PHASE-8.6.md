# Phase 8.6 staging checks

## Recruitment analytics

Open /employer/analytics as a recruiter with rating or stage permissions. The default window covers introductions in the last 90 days. Switch to 30 days, 365 days or all time. Counts describe applications introduced during that window and include subsequent outcomes. A reschedule does not count twice. Time to hire measures elapsed days from application to the first recorded hire event. A missing median means there are no dated hires.

Only approved non-draft vacancies from the active verified employer qualify. The recruiter's own applications are excluded. Check the same page in a separate candidate session and confirm employer data stays private.

## Interview evidence

Open the vacancy comparison as a panel member. Review competency ranges and differences of two points or more with the panel. A difference is a prompt for discussion. A human makes the hiring decision.

Migration 0017 adds nullable summaryConsentAt to interview_plans. Existing and new applications start with permission off. As a candidate, allow an AI summary on one application. As the recruiter, request the summary. The local model selects one attributed passage from each of up to six recent scorecards, considering the first six passages per card. Excerpts longer than 360 characters are shortened. If inference fails, the first passages are labeled separately. No recording, transcription or private review notes are used.

Withdraw permission and request again. The server should withhold the result even if withdrawal happened during inference. A summary already displayed can remain visible until cleared or the page is reloaded. KORE does not store a separate copy of the summary.

## Rollback

Keep the prior staging web image and existing Compose overrides. Recreate only the staging web service with the prior image if needed. Leave the nullable column in place to preserve consent records. Recheck readiness, Clerk sign-in, the closed ZITADEL pilot and role boundaries. Keep synthetic vacancies in the isolated rehearsal database.
