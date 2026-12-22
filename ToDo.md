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
