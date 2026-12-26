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
- Sign out of Clerk, sign in through ZITADEL with MFA and check the existing applicant profile. A linked login checks Clerk account status and verified address. Clerk organizations, staff privileges and billing stay on Clerk. Reauthenticate in Clerk and disconnect through Account security to invalidate linked sessions. Setting KORE_ZITADEL_LINKING=false disables access via links without deleting them.
- For team access, select a trial employer, return to Switch account or organization and open Manage members and invitations. Share the one-use invitation privately with the verified recipient. It expires after 24 hours. Confirm reviewer restrictions, role changes and removal. Keep at least one owner.
- Run `pnpm test:db` and `bash scripts/test-identity-restore.sh` with Docker. The second command restores encrypted synthetic data, checks durable hiring records, runs bounded membership reads and removes restored sessions, pending links and invitations. For a real recovery, separately secure the ZITADEL database, original master key and deployment secrets, and invalidate restored sessions before exposing either service.
- The private email test uses a disposable ZITADEL instance with Mailpit. Never route shared staging email to a test inbox. Before public onboarding, configure a verified sender, test delivery and resets with controlled recipients, then review both registration controls. Do not enable either for the closed pilot.

## Phase 7.6 session lifecycle

Staging uses a dedicated ZITADEL Actions v2 JSON webhook at https://staging.korestandard.com/api/identity/events. Subscribe only to user.locked, user.deactivated and user.removed. Use an eight-second timeout and leave interruptOnError disabled. Keep KORE_ZITADEL_EVENT_SECRET in the private VPS file referenced by the web service env_file entry, mode 0600. Redeploy on key rotation. No ZITADEL admin token belongs in KORE. If the file or trial flag is absent, the endpoint returns 404. Unsigned calls return 401 when configured.

KORE checks the timestamp and HMAC of the exact signed body, then maps aggregateID to a trial profile or voluntary link. Lock and deactivation end sessions issued up to the event time. Removal also detaches the identity. These events leave KORE records and Clerk accounts intact. Clerk updates through Inngest revoke linked sessions on lock, ban, unverified primary email or a changed primary address. Use Account security to end every KORE trial session for the signed-in account. This does not revoke Clerk or unrelated apps.

Test with two trial sessions and a synthetic linked profile. Confirm both sessions lose access on global logout. Sign in again and deactivate the tester upstream. Check that /applications redirects for the trial while Clerk still opens it. Verify removal with the original Clerk account before deleting the fixture. For rollback, detach only the KORE action target from these executions, disable the trial and redeploy. Keep Clerk webhooks and billing active.

## Migration and billing checks

Run `node scripts/identity-readiness.mjs` in the KORE staging web container. The report uses a read-only database transaction and returns counts. Investigate blockers against the source accounts. A green report covers only records present in this database. It cannot confirm the full Clerk directory, external subscriptions, outstanding invoices or user consent. Never use the report to authorize a cutover.

Trial employers can open Pilot plan and usage from the employer menu. Owners and reviewers see the same organization usage, but only owners may publish one standard vacancy after verification. Paid upgrades, featured vacancies and payment collection are unavailable in the trial. Existing Clerk organizations retain Clerk checkout and entitlements. Verify each paid plan and obtain voluntary account links before any production migration.

## Operating limits and rollback

A KORE session lasts up to one hour. KORE stores only a hash of the opaque session token and rechecks local membership on access. Tokens from the provider are discarded after login. Revocation relies on signed events. If delivery fails or is delayed, revoke the affected identity_sessions rows directly. KORE refreshes standalone names and verified emails on sign-in. KORE does not import paid plans or migrate accounts in bulk.

Set KORE_ZITADEL_TRIAL=false in the staging Compose environment and redeploy. The switch disables session acceptance and login without changing Clerk data. Revoke outstanding trial sessions before enabling the trial again within the original hour. Keep the additive tables for rollback. Do not remove Clerk keys, routes, or Inngest functions.
