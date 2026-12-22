# Uganda pilot on Dokploy

This configuration is for a new deployment on the 12 GB RAM, 200 GB SSD VPS. It keeps the existing local development Compose file separate. Use only synthetic records in staging. The application, model, database, PDF processing and antivirus run on the VPS. Clerk and hosted Inngest remain external. Resend is optional and off by default.

## Create the staging service

1. Put the reviewed source revision in a repository Dokploy can read. Choose **Docker Compose** with the repository as source and set the Compose path to `./compose.dokploy.yml`. Use a dedicated staging project. Leave automatic deployments off until the first restore drill is complete.
2. Use the [environment template](dokploy.env.example) in Dokploy’s environment editor. Generate two different random passwords. Keep them in the operator’s secret manager. The initialization script creates a non-superuser database owner on the first empty volume. Changing environment variables alone does not rotate existing database passwords.
3. Use a Clerk development instance for staging and separate test identities. Set the complete HTTPS origin in `APP_URL` so uploads and interviews accept the correct origin behind Traefik. The Clerk publishable key is included in the browser build. Rebuild after any change to that key. Server keys are runtime settings.
4. Add a [Dokploy domain](https://docs.dokploy.com/docs/core/docker-compose/domains) to **web** on container port **3000**, path `/`, with HTTPS and a valid certificate. Point the domain at the VPS. Restrict staging to testers. Do not give PostgreSQL or ClamAV domains or host ports. Check the generated Compose preview for service isolation. The database alias is `postgres` and scanner alias is `clamav`.
5. Deploy one web replica. The first build needs access to npm, Debian packages, Google Fonts and the pinned Hugging Face model. ClamAV needs signature updates. The web process runs as an unprivileged user, migrates the new database and checks vacancy visibility before serving requests. Live Clerk builds require the production configuration check at startup. Staging with test keys does not require a published policy.
6. Connect hosted Inngest to `https://YOUR-DOMAIN/api/inngest` and configure the existing signed Clerk event integration. Confirm webhook delivery, account creation and cleanup with designated test accounts. Make sure staging access controls permit approved integrations. Do not enable email until sender and recipient tests are authorized.

See [Dokploy Compose configuration](https://docs.dokploy.com/docs/core/docker-compose) for environment interpolation and deployment options. Only the web service needs external routing. Service memory limits are 3 GiB for web, 2 GiB for PostgreSQL and 4 GiB for ClamAV. Allow additional headroom during builds and signature reloads. Track total host usage, Docker layers, volumes and free disk. The limits do not reserve resources.

## Verify from the service consoles

Run these in the **web** container. The last command intentionally fails with development keys. It prints setting names only.

```sh
node --import tsx scripts/check-vacancies.ts
node --import tsx scripts/check-runtime.ts
node scripts/preflight.mjs
```

In the **clamav** container, run `clamdscan --version` and compare the loaded signature date to the latest successful update. If freshclam finished before the daemon started, run `clamdscan --reload` and check the loaded version again after reloading. Keep the scanner on a trusted private network. See [ClamAV Docker guidance](https://docs.clamav.net/manual/Installing/Docker.html).

From a trusted workstation run `node scripts/pilot-check.mjs https://YOUR-DOMAIN`. Monitor both health URLs and test alerts with the operator. Verify a signed-in 8 MiB PDF through the actual HTTPS proxy. Test organization switching, the review queue and both candidate and employer views. Keep UGX, district/city filters, EAT scheduling and the low-data page in acceptance testing.

## Protect the data

- The named volume `data` holds the PostgreSQL cluster. The `signatures` volume holds scanner updates. Preserve the project name and volumes on redeploy. Never use a volume-removal command on pilot data.
- Before upgrades, stream a logical dump from the **postgres** container to an encrypted backup outside this VPS. For example, on the host set `PG_CONTAINER` to the exact running database container and `BACKUP_RECIPIENT` to the verified recovery key fingerprint. Run the following in Bash with an approved private destination and a unique filename. Transfer only a successfully completed archive. Keep the recovery private key separately.

```bash
set -euo pipefail
umask 077
docker exec "${PG_CONTAINER:?}" pg_dump -U postgres -d kore -Fc |
  gpg --encrypt --recipient "${BACKUP_RECIPIENT:?}" --output "${NEW_ARCHIVE_PATH:?}"
```

- Schedule and monitor backups according to the approved recovery targets. Test decryption and restoration on a separate empty cluster as the application database owner, with outbound delivery disabled. Follow [the pilot runbook](../PILOT.md) to validate the restored data. Confirm archive age, retention, incident contact and restoration time before collecting real applications.
- Keep production in a separate Dokploy project and database. Roll back to the last verified image only if its schema is compatible. Preserve the failed database for reconciliation if recovery is necessary.
