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
