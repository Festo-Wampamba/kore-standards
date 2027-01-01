# KORE release checks

See the [product vision](PRODUCT_VISION.md), [architecture](ARCHITECTURE.md) and [delivery roadmap](ROADMAP.md).

## Phase 1

- [x] Build with the stable toolchain, run lint and type checks, and review the dependency audit.
- [x] Apply the migration journal twice on disposable PostgreSQL 16 and test identity cleanup.
- [x] Verify that concurrent requests cannot exceed posting and featuring limits or create duplicate applications.
- [x] Verify cross-organization listing isolation, old listing links and empty-organization routing against two database fixtures.
- [x] Check public filtering, signed-out application messaging and the employer sign-in redirect in Chrome.
- [ ] With a Clerk development account belonging to two organizations, switch A → B → A from listing detail and edit pages. Confirm that the sidebar and destination reflect the active organization without a 404 or previous employer data.
- [x] Reselect the single available Clerk organization and check its profile, pricing, draft creation, editing, publish restriction, cancellation and deletion in Chrome.
- [ ] Verify additional roles and paid publishing, featuring and delisting with an entitled Clerk test organization. Database tests cover limits and transitions.
- [ ] Check end-to-end Clerk event delivery via the configured Inngest integration. Local signature and handler registration tests do not establish hosted delivery.

## Phase 2

- [x] Continue the [tutorial at 6:37:27](https://www.youtube.com/watch?v=xIfSwINNM40&t=23847s) with private PDF upload and replacement, versioned submissions and candidate tracking.
- [x] Verify the local signed-in application workflow and background refresh with synthetic PDF content. Check that a replacement preserves submitted bytes.
- [ ] Retest the native file chooser and completed browser download. The automated browser restricted local file access and canceled the save.
- [x] Implement candidate and recruiter preferences, opt-in daily digests, verification requests, staff assignment, introductions, submitted-CV access, stages and ratings.
- [x] Test preference persistence, employer submission, non-staff denial and authorized recruiter updates in Chrome. Test reviewer decisions and cross-organization denial with disposable PostgreSQL.
- [ ] Configure trusted staff accounts and perform a live independent Clerk review. Verify hosted Inngest delivery and Resend using approved test recipients before launch.
- [ ] Review pre-existing published vacancies before rollout. Unapproved roles will no longer appear publicly.
- [ ] Check upload limits on the deployment host, scan PDFs, define retention for superseded files after application deletion and test backup restoration.

## Phase 3

- [x] Compare semantic retrieval against a keyword baseline using synthetic vacancies. Verify district, work arrangement and UGX constraints.
- [x] Verify private résumé extraction with a synthetic PDF and local Inngest. Test version replacement, access boundaries, duplicate delivery and exclusion of applied roles.
- [ ] Before launch, evaluate relevance with a larger Ugandan vacancy sample, review scans and unusual CV layouts, and benchmark concurrent requests on the deployment host.

## Dependency follow-up

TypeScript 6.0.3 stays pinned while the Next.js ESLint parser requires a version below 6.1. Three legacy ESLint plugins declare support only through ESLint 9. The installed ESLint 10 passes locally. Review the peer ranges and temporary pnpm overrides on the next stable upgrade.

## Phase 4

- [x] Verify consent, written drafts, reload recovery, follow-ups, submission and the human interview alternative in signed-in Chrome using the Entebbe fixture.
- [x] Exercise assignment, scheduling, early decision rejection, concurrent submissions, private evidence, feedback, reassessment and introduction boundaries on disposable PostgreSQL.
- [x] Test the offline paired-reviewer report on synthetic data. Keep both thresholds advisory.
- [ ] Conduct an end-to-end pilot with a separate assigned Clerk reviewer. Test scheduling, rescheduling, live confirmation and feedback with authorized accounts. Include keyboard and screen-reader users and interrupted connections.
- [ ] Have Ugandan practitioners review each role’s topics and rubric. Use independent paired ratings, panel decisions and participant feedback to assess consistency and accessibility per role. Record sample sizes, disagreements and revisions before adopting any threshold.
- [ ] Approve consent language, retention periods, deletion procedures and the reassessment escalation process before collecting real interview answers.

## Phase 5

- [x] Verify repeat migrations, recruiter permissions, organization and applicant isolation, stale actions, conflicting final decisions and chronological history on disposable PostgreSQL.
- [x] Check signed-in production-build shortlist search, sorting, filtering, hidden applicants, appointments, cancellation, feedback and both final decisions in Chrome with synthetic cases. Verify reload persistence and candidate-visible Kampala time.
- [ ] Before launch, repeat with separate authorized candidate and recruiter accounts across two Clerk organizations. Review retention, backup and the handling of corrections to final decisions.

## Phase 6

- [x] Restore a disposable PostgreSQL 16 archive and compare all synthetic rows, eight migrations and eleven validated foreign keys.
- [x] Exercise local production health probes, including a database outage, and check the privacy of KORE incident records.
- [x] Test public visibility, escaping, UGX, pagination, city and district queries on the low-data board. Transfer the Entebbe page through a throttled loopback proxy and compare its contents.
- [x] Verify private CV cleanup excludes current and submitted files. Test scanner behavior with a simulated clamd service, including malformed replies, timeouts and missing required configuration.
- [x] Run 20 local production searches at concurrency four, the production dependency audit and the deployment configuration check.
- [ ] Supply the missing live configuration, verify the private scanner and test hosted limits, staff access, delivery, log redaction and alert routing using the [pilot runbook](PILOT.md).
- [ ] Obtain approved contact and retention arrangements, agree recovery targets, restore a protected deployment backup in isolation and record recovery time.
- [ ] Conduct the consented Uganda field trial, including accessibility and interrupted mobile connections. Record participant outcomes and the release decision.

## Dokploy pilot preparation

- [x] Validate private PostgreSQL and ClamAV, unprivileged web startup, repeat migrations, origin checks behind HTTPS termination, and data persistence across web redeployment.
- [x] Run the local vacancy audit on passing and blocked examples, compare 31 synthetic Ugandan vacancies, exercise multi-column and image-only CVs, and verify 500 paginated vacancies.
- [x] Test encrypted recovery and real ClamAV scanning, including a benign signature marker and the 8 MiB application boundary.
- [ ] Connect the reviewed source to the intended Dokploy project and stage on the approved HTTPS domain. Repeat the checks in [the VPS guide](deploy/DOKPLOY.md) with the operator.
- [ ] Publish the approved support mailbox and retention notice before live enrollment. Verify independent staff, delivery, monitoring and offsite recovery on the actual deployment.

## Phase 8.5 interview reliability

- [x] Verify direct and TURN-relayed media with synthetic browser devices, separate Clerk accounts, audio-only fallback, rejoining, shared assessment and room expiry.
- [ ] Deferred until final pilot acceptance when two phones are available. Create fresh synthetic accounts and a confirmed booking. On MTN Uganda and Airtel Uganda mobile data with Wi-Fi off, check two-way audio and video, mute, camera controls, audio-only use, a 10-second network interruption, rejoining, shared assessment and expiry. Swap roles and repeat. Record the selected ICE path and results without credentials, personal details or recordings. Remove temporary accounts and bookings afterward.

## Pilot recovery and access

- [x] On 30 December 2026, run both encrypted local restore drills with synthetic data. Recruitment recovery took 7 seconds and identity recovery took 10 seconds. Both validated 17 migrations and 25 foreign keys. Restored temporary identity credentials were revoked.
- [x] On 31 December 2026 at 03:04:44 EAT, take a temporary encrypted staging application database dump. Restore in four seconds to an isolated PostgreSQL 16 cluster with no external network. Source and restore matched on 17 migrations, 25 validated foreign keys, nine users, six memberships and one session. The application role lacked administrative privileges and could not read pg_authid. Both before-flow31 and latest returned 200 on liveness and readiness and redirected anonymous organization requests to the Clerk handshake. Remove disposable containers and archive after the drill.
- [ ] Verify a retained offsite backup and authenticated rollback with populated synthetic applications, hiring events and CVs. All three tables were empty in the staging snapshot. The isolated image rehearsal did not switch live traffic.
- [x] On 30 December 2026, verify separate synthetic Clerk reviewer and verifier logins on staging. Both were denied administration. Candidate and recruiter accounts were denied the review desk. The verifier assigned a synthetic vacancy to the reviewer in an isolated copy of the staging image.
- [ ] Keep the staging staff and sender override alongside the TURN override during manual redeployments. Before a managed redeploy, reconcile these settings with the Dokploy environment. Replace synthetic access with approved independent staff before handling real records.
- [x] On 31 December 2026, Resend reported one synthetic message delivered to `delivered@resend.dev` from `KORE Standards <notifications@korestandard.com>` through the staging application sender. Scheduled alerts remain disabled. Retain the protected Resend Compose override alongside the TURN and staff overrides.
- [x] Activate the Resend SMTP provider on staging ZITADEL with STARTTLS on port 587. Verify SMTP authentication from the VPS, keep registration closed and confirm password reset is available.
- [x] Exercise password recovery on disposable ZITADEL v4.23.2 with Mailpit. Verify receipt, a successful password change, login with the new password, rejection of the old password and rejection of a reused code.
- [x] Send one reset from staging ZITADEL to the approved inbox for a new synthetic identity. Resend reported delivery on 31 December 2026.
- [x] On 31 December 2026, set the missing English reset and password-change footers on staging ZITADEL. The private inbox drill reproduced both warnings before correction and verified reset, new login, rejection of the old password and rejection of code reuse. The corrected private flow and staging reset send had zero matching email or missing-translation log entries. See [notification privacy checks](deploy/ZITADEL.md#password-notification-privacy).
- [ ] Check all enabled notification types and languages before real enrollment. Restrict historical log access and verify expiry under the retention policy. The template fix prevents these two warnings but does not erase earlier entries.
- [x] On 31 December 2026, staging recorded reset mail sent at 15:02 EAT. The email-link attempt did not produce a change event. A fresh code returned directly by the staging API opened the ZITADEL reset form. The form changed the password at 15:08:56 EAT. ZITADEL sent the confirmation and accepted the new password. The test session was revoked and the disposable identity removed at 15:09:16. The API and login log sample covered 161 lines with no matching email, credential or translation warning patterns.
- [ ] Verify email-link recovery end to end. On 31 December 2026 ZITADEL recorded a reset email at 15:32 EAT. Despite a reported reset, the password timestamp still matched account creation and there were no password-change events before the disposable account was removed at 23:32 EAT. In the next supervised run, trace the reset button destination and form result without storing codes or links. Confirm Resend key scope and reconcile staging overrides with Dokploy before a managed redeploy.
- [x] On 31 December 2026, four separate synthetic Clerk sessions on public staging matched their expected users and organizations. The verifier and reviewer saw distinct review views and received 403 from administration. The candidate and recruiter received 404 at the review desk.
- [x] On the staging VPS, use the deployed image with an isolated database and synthetic application. Verify the vacancy, assign an independent reviewer, enforce consent for a human interview, schedule and reschedule it, and confirm only the candidate saw the private instructions in the candidate and recruiter views. Remove the temporary employer, recruiter, candidate and isolated services. No hiring decision was made.
- [x] On 31 December 2026, repeat in an isolated copy of the staging image with a synthetic submitted CV fixture. Record the human-approved introduction after a simulated review. Verify that the candidate sees feedback and neither the employer nor candidate sees the internal reviewer reason. Confirm the employer booking as the candidate and record simulated interview feedback as the recruiter. The event history shows three events in order and the application reached the interviewed stage.
- [x] Record the human-authorized hire for the synthetic Assistant Accountant on the isolated staging copy. The employer confirmed the decision, the fourth event was hired, and the candidate saw Hired and the final feedback. Decision and booking controls were no longer available. The disposable database regression test also rejected stale and conflicting final decisions. Verified deletion of both temporary Clerk users and their organization, then removed the isolated services and network. Shared staff accounts remain configured.
- [x] Verify that Google and GitHub authorization requests include state and the staging ZITADEL callback and reach the provider login forms.
- [x] On 31 December 2026, confirm that the Google and GitHub provider IDs match the approved pilot mappings and the administrator link is separate. Verify on staging that overlapping login attempts retain separate cookies, cancelling one preserves the other, and a callback can exchange its code after another sign-in starts.
- [x] GitHub social sign-in completed on 31 December 2026 at 02:30 EAT. ZITADEL matched the linked GitHub tester, KORE created a session and the tester reached the organization chooser.
- [x] On 31 December 2026, verify simultaneous Google and GitHub staging sessions. Google had no employer memberships and GitHub had two. Neither tester had administrator access. GitHub sign-out preserved the original Google session. After Google sign-out the protected page required sign-in and both testers had zero KORE session records.

## Phase 8.6 interview intelligence and recruitment analytics

- [x] Add competency ranges, panel discussion prompts and attributed evidence excerpts. Require per-application candidate permission for AI summaries and keep hiring decisions with people.
- [x] Add employer analytics by introduction period and vacancy, including interview milestones, outcomes and median time to hire. See [operating notes](deploy/PHASE-8.6.md).
- [x] On 1 January 2027, pass 139 automated tests and migrate an isolated staging restore. Rehearse two synthetic cohorts on the staging VPS with separate Clerk users. Verify 90-day and 30-day counts, mobile width, panel details, denial by default, two locally selected quotations and denial after withdrawal.
- [x] Deploy staging web image c7f79b67419c with the existing environment. Confirm 18 migrations, zero existing opt-ins, healthy readiness and a redirect for signed-out analytics access.
- [x] On public staging, verify Clerk login for candidate, recruiter, reviewer and verifier. Confirm employer empty state, candidate redirect, separate review views and denied admin access for both staff roles. Verify removal of the temporary Clerk pair and organization, rehearsal containers and network. Keep shared staff accounts.
