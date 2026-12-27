# KORE staging sign-in trial

Clerk continues to handle normal sign-in, sign-up, organizations, webhooks and billing. Only the exact APP_URL https://staging.korestandard.com with KORE_ZITADEL_TRIAL=true accepts a trial login. Dokploy Compose enables the flag by default for this isolated pilot. Other origins and an unset flag outside Compose stay on Clerk. No application secret or ZITADEL admin credential is needed in KORE.

The public client and two approved ZITADEL subject IDs live in src/services/identity/policy.ts. They are identifiers, not credentials. The ZITADEL project is KORE Standards Staging. Its web client accepts code flow with S256 PKCE, the single callback https://staging.korestandard.com/auth/trial/callback and logout return https://staging.korestandard.com/sign-in. The Google and GitHub clients still return to the identity server at /idps/callback.

## Test the pilot

1. Sign out of Clerk or use a separate browser profile. Open /sign-in and choose the ZITADEL trial. Use the linked Google or GitHub tester. Only these two profiles can create standalone KORE accounts while signup is closed. Public registration remains closed. Never use real CVs in this test.
2. Choose the applicant option. Open applications, résumé and search. Check that the profile belongs to the selected tester. Repeating sign-in should reuse the profile. Matching email alone must never link an existing Clerk account.
3. Open /auth/trial/organizations. Create two test employers, switch between them, and return to the applicant view. Each new organization starts unverified. KORE stores membership locally. Owners can manage one standard published listing under the existing verification rules. Reviewers can rate and move introduced applicants. Neither role grants KORE staff powers or featured listings. Test accounts receive no alert emails.
4. Sign out and check that protected URLs require authentication. Repeat with the second provider and check that the first user's employer list and applications remain private. Verify regular Clerk sign-in separately.

## Phase 7.5 checks

- Apply migration 0009 before starting the web service. Staging Compose enables KORE_ZITADEL_LINKING. Outside Compose, set it explicitly for this test. Keep KORE_ZITADEL_REGISTRATION=false and the ZITADEL registration policy closed. Clerk signup and its webhook continue unchanged.
- For a voluntary link, use a fresh Clerk login and an independently provisioned ZITADEL tester with the same verified email and an authenticator. Do this before creating a standalone KORE profile for that subject. Open Account security in the applicant menu within five minutes. Select Verify and link ZITADEL, authenticate and return to Clerk. A matching email alone grants nothing. Previously created KORE profiles cannot be merged.
- Sign out of Clerk, sign in through ZITADEL with MFA and check the existing applicant profile. A linked login checks Clerk account status and verified address. Clerk manages membership changes, staff privileges and billing. Phase 7.9 adds synchronized employer access. Reauthenticate in Clerk and disconnect through Account security to invalidate linked sessions. Setting KORE_ZITADEL_LINKING=false disables access via links without deleting them.
- For team access, select a trial employer, return to Switch account or organization and open Manage members and invitations. Share the one-use invitation privately with the verified recipient. It expires after 24 hours. Confirm reviewer restrictions, role changes and removal. Keep at least one owner.
- Run `pnpm test:db` and `bash scripts/test-identity-restore.sh` with Docker. The second command restores encrypted synthetic data, checks durable hiring records, runs bounded membership reads and removes restored sessions, pending links and invitations. For a real recovery, separately secure the ZITADEL database, original master key and deployment secrets, and invalidate restored sessions before exposing either service.
- The private email test uses a disposable ZITADEL instance with Mailpit. Never route shared staging email to a test inbox. Before public onboarding, configure a verified sender, test delivery and resets with controlled recipients, then review both registration controls. Do not enable either for the closed pilot.

## Phase 7.6 session lifecycle

Staging uses a dedicated ZITADEL Actions v2 JSON webhook at https://staging.korestandard.com/api/identity/events. Subscribe only to user.locked, user.deactivated and user.removed. Use an eight-second timeout and leave interruptOnError disabled. Keep KORE_ZITADEL_EVENT_SECRET in the private VPS file referenced by the web service env_file entry, mode 0600. Redeploy on key rotation. No ZITADEL admin token belongs in KORE. If the file or trial flag is absent, the endpoint returns 404. Unsigned calls return 401 when configured.

KORE checks the timestamp and HMAC of the exact signed body, then maps aggregateID to a trial profile or voluntary link. Lock and deactivation end sessions issued up to the event time. Removal also detaches the identity. These events leave KORE records and Clerk accounts intact. Clerk updates through Inngest revoke linked sessions on lock, ban, unverified primary email or a changed primary address. Use Account security to end every KORE trial session for the signed-in account. This does not revoke Clerk or unrelated apps.

Test with two trial sessions and a synthetic linked profile. Confirm both sessions lose access on global logout. Sign in again and deactivate the tester upstream. Check that /applications redirects for the trial while Clerk still opens it. Verify removal with the original Clerk account before deleting the fixture. For a temporary rollback, disable the trial and redeploy. Leave event subscriptions configured for reactivation. Keep Clerk webhooks and billing active.

## Migration and billing checks

Run `node scripts/identity-readiness.mjs` in the KORE staging web container. The report uses a read-only database transaction and returns counts. Investigate blockers against the source accounts. A green report covers only records present in this database. It cannot confirm the full Clerk directory, external subscriptions, outstanding invoices or user consent. Never use the report to authorize a cutover.

Trial employers can open Pilot plan and usage from the employer menu. Owners and reviewers see the same organization usage, but only owners may publish one standard vacancy after verification. Paid upgrades, featured vacancies and payment collection are unavailable in the trial. Existing Clerk organizations retain Clerk checkout and entitlements. Verify each paid plan and obtain voluntary account links before any production migration.

## Phase 7.7 migration rehearsal

1. Run `pnpm test:db` and `pnpm identity:restore` from the repository with Docker. Both use disposable databases. Check CV bytes, application ownership, organization boundaries, and revocation after unlink. The restore drill compares durable tables after applying the same rollback code used at startup.
2. In the staging web container run `node scripts/identity-reconcile.mjs`. This requires the exact staging origin and a Clerk development key. It compares Clerk user and organization IDs against the same PostgreSQL snapshot used for the local audit. It reads at most 10,000 entries per directory and checks up to 50 organization subscriptions. Further plans are marked unresolved. No identifiers, tokens or CV contents appear in the report.
3. Exit 0 means the scoped checks matched. Exit 2 means the comparison found blockers. Exit 1 means it could not finish. Repeat with account changes paused if directory pagination or webhook timing may have affected counts. Review missing accounts with the owner of the Clerk instance. Never import by email, assume a non-default plan is paid, or change subscriptions on the strength of this report.
4. Test with a synthetic applicant. Upload a PDF under Clerk, link with MFA, compare the downloaded bytes, disconnect, and confirm Clerk can still download the original while ZITADEL cannot. In a browser verify the Google and GitHub return paths, employer switching, account security, reviewer restrictions, and sign-out. Remove only the temporary fixtures.
5. Keep production on Clerk. A staging match does not verify production ownership, entitlements or consent. Require a separate production inventory, billing review, verified sender and inbox tests, production preflight, recovery drill and pilot approval before a cutover. Do not put live credentials in staging.

## Phase 7.8 Clerk directory repair

Run these commands **inside the staging web container**. The repair copies missing user and organization profiles under their original Clerk IDs. It does not merge by email, enroll users in ZITADEL, grant roles, approve employers, subscribe anyone to alerts or change billing.

1. Run `node scripts/identity-reconcile.mjs` and review the missing counts. Check Clerk membership and billing for each affected employer. Pause directory edits during the repair.
2. Run `node scripts/identity-backfill.mjs` for a read-only preview. Confirm the user and organization counts. A conflicting email, duplicate ID, locked account or unverified primary email stops the batch. Resolve conflicts in the source system and repeat the preview.
3. For an approved staging repair, run `node scripts/identity-backfill.mjs --apply <plan>` using the digest from the preview. The command checks the staging origin, development key and database target, refetches the directory and verifies the pending insert set inside one transaction. A changed plan aborts. The command is limited to a directory of 100 total entries. It never overwrites existing profiles or preferences.
4. Preview again. Both missing counts should be zero. Reconcile again and check `directoryMatched`. Exit 2 can still indicate voluntary links, Clerk-managed organizations or paid-plan review. Do not remove those controls to get a green report. Directory backfill alone grants no employer privileges. See Phase 7.9.
5. If the database write fails, the transaction rolls back. If the connection drops, run another preview before retrying. After commit, investigate unexpected rows by their Clerk ID. Do not bulk-delete them because applicant and employer records cascade.

## Phase 7.9 — Uganda employer migration

KORE owns employer records and switching for ZITADEL sessions, just as it does for the Kampala and Gulu trial employers. Keep Clerk organization IDs so vacancies, applications, verification and usage remain attached. Do not create separate ZITADEL administrative tenants or grant identity administrator roles to employers.

1. After migration 0010, run `node --import tsx scripts/identity-employers.mjs` inside the staging web container. Compare the counts and plan allowances with Clerk Development. The command requires a matched directory, up to 50 employers, up to 100 members each, an administrator and a single active subscription item. Investigate missing accounts, unsupported roles, incomplete pages, unmanaged memberships and billing changes before proceeding.
2. Run `node --import tsx scripts/identity-employers.mjs --apply <digest>` with the reviewed preview digest. It rechecks Clerk, replaces only previously synchronized membership sets in one transaction and clears affected organization selections. Repeat the preview and expect zero changes.
3. Test voluntary dual-login linking and MFA. A linked user can select only a synchronized membership. Compare vacancy usage and permissions with Clerk. Free plans without posting features get zero vacancies. Enterprise with the 15-post and unlimited featured features keeps both limits. Existing review and verification checks still apply. Membership administration and payment changes require Clerk.
4. Repeat the preview after Clerk changes. Until resynchronized, a mismatch or Clerk API failure denies the affected organization in ZITADEL sessions. Native trial organizations retain their own limits. The readiness audit still counts Clerk dependencies because independent billing and consent are required before cutover.

## Phase 7.10 — KORE subscription entitlements

Migration 0011 copies the previously reviewed plan slug and all feature slugs into employer_subscriptions once. For new imports, the first employer sync seeds a grant from an active subscription. As of Phase 7.11, subsequent imports skip existing teams and grants. The Phase 7.9 billing comparison now applies at import only. Both Clerk and linked ZITADEL sessions use the same KORE grant on staging. Unmigrated Clerk organizations and native ZITADEL trials keep their previous behavior.

Operators can change a single migrated employer inside the staging web container. Verify the organization ID, the current revision and the approved plan before running this example with the placeholders replaced.

```sh
node scripts/identity-subscription.mjs <<'JSON'
{"organizationId":"org_REPLACE","revision":1,"plan":"free_org","expiresAt":null}
JSON
```

Choose free_org, enterprise or suspend. Use a future UTC ISO timestamp for a fixed term or null for no expiry. Suspension requires null. A successful write increments the revision. Read back the effective limits with the employer preview and verify the pricing screen. To reverse a change, use the new revision and the previous approved plan and expiry. An absent, expired or suspended grant provides no listing features. Existing vacancies are never automatically removed.

This operator workflow does not charge cards, renew subscriptions or cancel Clerk contracts. Reconcile ongoing billing separately before production. A Clerk payment change no longer alters a migrated staging grant. Disabling ZITADEL leaves KORE grants in effect for Clerk sign-in. Reverting to the Phase 7.9 application would resume Clerk plan enforcement, so compare grants before reverting.

## Phase 7.11 — KORE teams and subscriptions

Migration 0012 preserves the imported permission list as a ceiling on each original role. KORE membership is authoritative for migrated organizations under both sign-in methods. Clerk remains available for login, account linkage and legacy teams. The Phase 7.9 membership refresh procedure applies only at first import. Repeating an import cannot reinstate removed colleagues. Do not roll back to 7.10 without reconciling membership changes first.

- Sign in with ZITADEL, choose a team at /auth/trial/organizations and open Manage members and invitations. Original Clerk users first link their accounts through /auth/trial/security using both sign-ins. Owners share a private one-use link valid for 24 hours. The recipient must sign in with the invited verified address and open the link. Public registration and outgoing email remain closed.
- Reviewers can rate and move applicants. Owners also manage vacancies and team access. An explicit role change replaces imported restrictions with the selected KORE role. Keep an owner at all times. Demotion or removal cancels the affected owner's invitations. Removal ends active ZITADEL sessions in that team and blocks access through old Clerk organization selections.
- /employer/pricing shows the active team’s plan and usage. /employer/subscriptions additionally requires an owner whose KORE user ID is listed in KORE_SUBSCRIPTION_ADMIN_IDS (comma-separated, empty by default). Set that in Dokploy only after appointing a trusted subscription operator. Never list a customer simply because they own an employer. Changes check the current team and revision, use Kampala local expiry time and do not process payments. The operator CLI remains available without granting web access.

## Operating limits and rollback

A KORE session lasts up to one hour. KORE stores only a hash of the opaque session token and rechecks local membership on access. Tokens from the provider are discarded after login. Revocation relies on signed events. If delivery fails or is delayed, revoke the affected identity_sessions rows directly. KORE refreshes standalone names and verified emails on sign-in. KORE mirrors active plan features without moving subscriptions or linking accounts in bulk.

Set KORE_ZITADEL_TRIAL=false in the staging Compose environment and redeploy. The switch disables session acceptance and login without changing Clerk data. On staging with a Clerk test key, startup after migrations revokes all KORE trial sessions, pending link requests and outstanding invitations when explicitly disabled. Setting only KORE_ZITADEL_LINKING=false ends linked sessions and cancels pending links while preserving standalone sessions and invitations. Neither mode deletes durable links or applicant data. Verify all old web replicas have stopped and check the audit counts before re-enabling. If a previous replica wrote sessions during rollout, rerun `node scripts/identity-rollback.mjs` inside the disabled web container. Reissue revoked invitations when appropriate. Keep the additive tables for rollback. Do not remove Clerk keys, routes, or Inngest functions.

## Phase 7.12 — Central administration

The staging console at /admin uses a separate KORE_ADMIN_IDS setting in Dokploy. It defaults to empty. Explicitly appointed, active Clerk users with a local KORE record can enter using a Clerk session. An ordinary linked ZITADEL session, an employer owner role, a verifier role and KORE_SUBSCRIPTION_ADMIN_IDS confer no central access. Clerk administrator access requires a verified primary address, an active authenticator app enrollment and a Clerk session with both factors verified. Sign out and sign back in after enrollment. Use a dedicated staff account without employer memberships. Set comma-separated Clerk user IDs in the staging Compose environment and redeploy. Remove an ID and redeploy to withdraw that appointment.

The job board sidebar shows KORE administration to appointed users. The overview counts profiles, linked users, employers, verified employers, published vacancies and applications. The audit tab lists the latest 100 successful central changes. Each entry records the actor, action, target, reason and time. Keep personal details and credentials out of reasons. Earlier changes made through other tools are outside this log.

- Suspension blocks KORE access and clears KORE sessions, pending link requests and invitations issued by that user. It leaves the identity provider, historical applications and memberships intact. Restoring access does not restore deleted sessions. Administrators cannot suspend themselves or other appointed administrators.
- Verify an independent employer only after checking its supporting documents. Vacancies still require the existing individual review. The review desk keeps its separate permissions.
- Subscription changes apply to existing KORE grants. Plan changes require the current revision. Fixed terms use Kampala time. Suspending or changing a grant does not charge a card or remove existing vacancies.

### ZITADEL Super Administrator

Apply migration 0014 before starting the app. On staging, an operator can reserve an appointment in zitadel_admins for a specific human user. Use the exact subject key produced by userIdFor with the configured issuer and immutable ZITADEL user ID, plus the lowercase primary address. Never grant access based on email alone. These appointments do not grant ZITADEL instance administration or Clerk privileges. Keep public registration closed.

Complete verified provider enrollment privately and pair an authenticator under ZITADEL security settings. Start a fresh ZITADEL sign-in from /sign-in in a browser profile signed out of Clerk. The signed OIDC response must prove MFA, and the verified address and subject must match the reservation. For an existing Clerk profile, first use voluntary dual-login linking at /auth/trial/security. No account merge is automatic.

An approved session opens /admin directly and lasts up to one hour. Older and ordinary sessions do not inherit access. Revoke the appointment by deleting its exact subject key from zitadel_admins. The next admin request checks that record, session expiry, account suspension and any required identity link again. Disable KORE_ZITADEL_TRIAL to stop all ZITADEL sign-ins and retain the separate Clerk MFA path.
