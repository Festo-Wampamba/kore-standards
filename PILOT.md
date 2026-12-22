# KORE Uganda pilot runbook

Start with the [Dokploy VPS deployment guide](deploy/DOKPLOY.md) and [environment template](deploy/dokploy.env.example). The local Compose file is for development only.

## Release decision

Use synthetic accounts until the operator signs off the open items in [ToDo.md](ToDo.md). The local checks do not authorize public enrollment. Record the build, host, migration version, responsible operator and rollback decision for each pilot.

### Before taking traffic

1. Install the pinned Node and pnpm toolchain, PostgreSQL 16, Poppler and a private ClamAV daemon. Run `pnpm install --frozen-lockfile` and `pnpm model:setup`. Keep the model files available at runtime. Use the same server environment for migrations and the application. Keep secrets in deployment settings.
2. Set the HTTPS origin in `APP_URL`, configure production Clerk keys and webhook verification, independent KORE staff IDs, hosted Inngest keys and the trusted scanner. Leave `INNGEST_DEV` unset. Keep `ALERTS_ENABLED=false` until a controlled delivery test is approved. Run `pnpm pilot:preflight`. This checks settings and dependencies only. Verify the staff assignments, scanner signatures, database connectivity and service callbacks separately.
3. Route scanner traffic only over a trusted private network. Configure `CLAMAV_HOST` and `CLAMAV_PORT`, normally 3310. Use `CLAMAV_REQUIRED=true` in staging. Live Clerk keys require scanning. Unconfigured development can use synthetic PDFs without scanning. An unavailable required scanner blocks new uploads. Verify a clean PDF and a scanner-vendor test fixture in staging. Confirm proxy and host limits allow an 8 MiB PDF.
4. Install GnuPG for the encrypted restore drill. Run `pnpm lint`, `pnpm typecheck`, `pnpm test:db`, `pnpm test:restore`, `pnpm audit --prod` and `pnpm build`. Rehearse migrations on a restored copy, then take a recovery point before `pnpm db:migrate` on the target. Start with `pnpm start`. Point hosted Inngest at `/api/inngest` and verify signed Clerk synchronization using dedicated test accounts.
5. Run `pnpm pilot:check https://your-pilot-host.example` against the intended environment. This performs signed-out read checks and 20 public location searches at concurrency four. Default trial budgets are 32 KiB for the low-data results HTML and 1.5 seconds for p95 search time from the probe host. Measure again with realistic vacancy counts. These are starting budgets, not service guarantees.

### Monitoring and response

- Poll `/health/live` for process availability and `/health/ready` for a bounded PostgreSQL read of listing, interview and hiring tables. Expect HTTP 200 and an uncached status. A readiness failure returns 503. On repeated failures remove the instance from traffic and check connectivity, permissions and migrations. Avoid restart loops when the database is unavailable.
- Route the KORE JSON log events `database_unavailable`, `request_error`, `board_unavailable` and `slow_board` to the operator. The last event means server-side low-data rendering took over one second. Check the `Server-Timing` header. Record response code, event counts and timing. Exclude query strings, cookies, credentials, CVs, SQL values and interview answers from proxy and host logs. Check the host's separate framework logs for redaction.
- Test the alert destination and escalation owner before launch. Monitor Inngest failures and email bounces separately. A healthy database does not establish successful delivery.

### Privacy and recovery

- Review [the public notice](src/app/privacy/route.ts) with the pilot operator. Add the approved contact, deletion process, retention intervals and policy for recruiter copies and backups. Check reviewer independence and two-organization switching before handling personal data.
- `UNUSED_CV_DAYS` measures age from upload. Run `pnpm cv:unused` to count eligible files. Only after approving policy and a recovery point, `pnpm cv:unused --apply` removes old files referenced by neither a current CV nor an application. This does not expire active applications or their histories.
- Configure encrypted, access-controlled backups outside the database host with an approved schedule, retention and recovery target. Back up the entire database including the Drizzle journal and PDF bytes. Use a restricted PostgreSQL service configuration and a private backup directory. For a custom archive, run `pg_dump --format=custom --file="$ARCHIVE" --dbname=service=kore_source`. Verify completion and archive readability. Never commit backup files.
- Rehearse with `pg_restore --exit-on-error --single-transaction --no-owner --no-privileges --dbname=service=kore_empty_restore "$ARCHIVE"` only against a new empty isolated database. Reapply required grants. Isolate outbound email and background events. Compare migration history, application and decision counts, file integrity and access boundaries with the source snapshot. Record elapsed time and the newest recovered record. Reconcile deletion requests before returning restored data to service.
- On a failed rollout, stop new writes and background delivery, preserve the failed state, and roll back the application only if the schema is compatible. Otherwise restore to a separate database and reconcile newer writes before switching connections. Verify probes and permissions before resuming. The disposable drill tests recovery mechanics only.

### Field trial

Use consented participants with separate candidate, reviewer and recruiter accounts. Include Kampala and regional locations, mobile devices, keyboard and screen-reader users. Test UGX pay intervals, district and city search, the text-only `/lite` route, connection loss after saving, human interview requests, EAT appointments, review outcomes and candidate feedback. Applications require the full signed-in site. Compare paired human ratings using the [Phase 4 instructions](README.md#phase-4-interviews). Record anonymized task counts, completion times and issues. Stop enrollment if a private record is exposed, a decision is duplicated or recovery fails.

## Local rehearsal evidence

The isolated PostgreSQL 16 restore matched the synthetic source rows, eight migrations and eleven validated foreign keys. The restored database rejected an invalid application reference. On a separate local app instance with an unreachable database, liveness returned 200 and readiness returned 503. The production build passed signed-out access checks. The unit suite uses a protocol simulator. A separate ClamAV 1.5.5 daemon with refreshed signatures accepted a clean synthetic PDF and detected a harmless custom test marker. The validator rejected 8 MiB plus one byte. The real scanner test used the application validation and scanning functions, bypassing any external proxy.

On the small synthetic board the full HTML measured 91,209 bytes and the low-data HTML measured 1,914 bytes, excluding other resources. Twenty location searches with four concurrent requests had a 33 ms median and 79 ms p95 on localhost. The 1,728-byte Entebbe page arrived unchanged in 1.22 seconds through a loopback proxy delaying the first response by 300 ms and sending 256 bytes every 125 ms. Field performance and hosted service delivery remain unmeasured.

## Dokploy staging rehearsal

The local three-service Compose deployment used a fresh PostgreSQL volume, a private scanner and test Clerk keys. The application ran as UID 1000. Its database owner had no superuser, role creation or database creation permissions. All three services passed their health checks. Recreating the web service preserved the database. A deliberately unverified synthetic vacancy triggered the audit and stayed off the public board. The post-cleanup audit found 500 approved synthetic vacancies and no blockers.

| Local test | Observed result |
| --- | --- |
| Same title search on 500 vacancies | HTML fell from 9,266,406 to 429,891 bytes with 20 results per page |
| Pagination | All 500 distinct titles across 25 pages, with district and city preserved |
| Low-data home on 500 vacancies | 3,838 bytes of HTML |
| 20 location requests with four concurrent clients | Median 33 ms, p95 77 ms |
| Matching across 31 synthetic Ugandan roles | 16 of 16 expected top results with both fallback and MiniLM |
| Recovery drill | Encrypted synthetic archive restored and validated in four seconds on the local test machine |

These measurements describe local fixtures only. The matching sample does not establish better relevance for MiniLM. Two-column PDF checks cover paired section headings. Image-only scans require a text-based replacement. No public domain, real participant records, hosted event delivery or offsite recovery service was used.
