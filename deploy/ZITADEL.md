# KORE staging sign-in trial

Clerk continues to handle normal sign-in, sign-up, organizations, webhooks and billing. Only the exact APP_URL https://staging.korestandard.com with KORE_ZITADEL_TRIAL=true accepts a trial login. Dokploy Compose enables the flag by default for this isolated pilot. Other origins and an unset flag outside Compose stay on Clerk. No application secret or ZITADEL admin credential is needed in KORE.

The public client and two approved ZITADEL subject IDs live in src/services/identity/policy.ts. They are identifiers, not credentials. The ZITADEL project is KORE Standards Staging. Its web client accepts code flow with S256 PKCE, the single callback https://staging.korestandard.com/auth/trial/callback and logout return https://staging.korestandard.com/sign-in. The Google and GitHub clients still return to the identity server at /idps/callback.

## Test the pilot

1. Sign out of Clerk or use a separate browser profile. Open /sign-in and choose the ZITADEL trial. Use the linked Google or GitHub tester. Only these two synthetic ZITADEL profiles are admitted. Public registration remains closed. Never use real CVs in this test.
2. Choose the applicant option. Open applications, résumé and search. Check that the profile belongs to the selected tester. Repeating sign-in should reuse the profile. Matching email alone must never link an existing Clerk account.
3. Open /auth/trial/organizations. Create two test employers, switch between them, and return to the applicant view. Each new organization starts unverified. KORE stores membership locally. Owners can manage one standard published listing under the existing verification rules. Reviewers can rate and move introduced applicants. Neither role grants KORE staff powers or featured listings. Test accounts receive no alert emails.
4. Sign out and check that protected URLs require authentication. Repeat with the second provider and check that the first user's employer list and applications remain private. Verify regular Clerk sign-in separately.

## Operating limits and rollback

A KORE session lasts up to one hour. KORE stores only a hash of the opaque session token and rechecks local membership on access. Tokens from the provider are discarded after login. Upstream account suspension does not revoke a local session immediately. Revoke that user's identity_sessions rows for immediate removal. There is no automated migration, identity linking, lifecycle synchronization or paid-plan import for trial users.

Set KORE_ZITADEL_TRIAL=false in the staging Compose environment and redeploy. The switch disables session acceptance and login without changing Clerk data. Revoke outstanding trial sessions before enabling the trial again within the original hour. Keep the additive tables for rollback. Do not remove Clerk keys, routes, or Inngest functions.
