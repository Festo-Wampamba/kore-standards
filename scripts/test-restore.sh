#!/usr/bin/env bash
# Exercise a disposable PostgreSQL backup/restore drill. Never use the configured database.
set -Eeuo pipefail

export LC_ALL=C
umask 077
repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd "$repo_root"

if ! command -v docker >/dev/null 2>&1; then
  echo "test-restore: docker is required" >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "test-restore: docker daemon is unavailable" >&2
  exit 1
fi

drizzle_kit=${DRIZZLE_KIT:-}
if [[ -z "$drizzle_kit" ]]; then
  drizzle_kit=$(command -v drizzle-kit || true)
fi
if [[ -z "$drizzle_kit" && -x "$repo_root/node_modules/.bin/drizzle-kit" ]]; then
  drizzle_kit="$repo_root/node_modules/.bin/drizzle-kit"
fi
if [[ -z "$drizzle_kit" || ! -x "$drizzle_kit" ]]; then
  echo "test-restore: drizzle-kit is required" >&2
  exit 1
fi

workdir=$(mktemp -d "${TMPDIR:-/tmp}/kore-restore.XXXXXX")
container=""
export GNUPGHOME="$workdir/gnupg"
mkdir -m 700 "$GNUPGHOME"

cleanup() {
  set +e
  if [[ -n "$container" ]]; then
    docker stop "$container" >/dev/null 2>&1 || true
  fi
  gpgconf --kill gpg-agent >/dev/null 2>&1 || true
  rm -rf -- "$workdir"
}
trap cleanup EXIT INT TERM

fail() {
  echo "test-restore: $*" >&2
  exit 1
}

suffix=$(node -p "require('node:crypto').randomBytes(8).toString('hex')")
source_db="kore_restore_source_${suffix}"
target_db="kore_restore_target_${suffix}"
db_password=$(node -p "require('node:crypto').randomBytes(24).toString('hex')")
org_id="org-uganda-${suffix}"
user_id="candidate-uganda-${suffix}"
email="amina.${suffix}@example.invalid"
job_id=$(node -p "require('node:crypto').randomUUID()")
resume_key="resume-${suffix}"
interview_id=$(node -p "require('node:crypto').randomUUID()")
actor_id="kore-reviewer-${suffix}"

container=$(docker run --rm -d \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD="$db_password" \
  -e POSTGRES_DB="$source_db" \
  -p 127.0.0.1::5432 \
  postgres:16-alpine)
[[ -n "$container" ]] || fail "could not start disposable PostgreSQL container"

db_port=$(docker port "$container" 5432/tcp | awk -F: 'END { print $NF }' | tr -d '[:space:]')
[[ "$db_port" =~ ^[0-9]+$ ]] || fail "could not determine disposable PostgreSQL port"

export DB_USER=postgres DB_PASSWORD="$db_password" DB_HOST=127.0.0.1 DB_PORT="$db_port" DB_NAME="$source_db"
export CLERK_SECRET_KEY=local-restore-drill CLERK_WEBHOOK_SECRET=local-restore-drill

ready=0
for _ in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d "$source_db" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
(( ready == 1 )) || fail "disposable PostgreSQL did not become ready"

echo "Migrating fresh source database with drizzle-kit..."
"$drizzle_kit" migrate

echo "Seeding synthetic Uganda recruitment data..."
docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$source_db" <<SQL
BEGIN;

INSERT INTO organizations (id, name, "imageUrl", "verifiedAt", "verifiedBy")
VALUES ('$org_id', 'Kampala Community Health', NULL, '2026-12-20 07:00:00+00', '$actor_id');

INSERT INTO users (id, name, email, "imageUrl")
VALUES ('$user_id', 'Amina Nakato', '$email', '');

INSERT INTO resume_files (key, "userId", content)
VALUES ('$resume_key', '$user_id', decode('255044462d312e370a5547414e44412d524553554d45', 'hex'));

INSERT INTO user_resumes ("userId", "resumeFileUrl", "resumeFileKey", "aiSummary", "summaryState")
VALUES ('$user_id', '/api/resume', '$resume_key', 'Registered nurse with Kampala community health experience.', 'ready');

INSERT INTO job_listings (
  id, "organizationId", title, description, wage, "wageInterval", city, district,
  "locationRequirement", "experienceLevel", status, type, "postedAt",
  "reviewerId", "approvedBy", "approvedAt"
)
VALUES (
  '$job_id', '$org_id', 'Community Health Nurse',
  'Coordinate community health visits and maintain patient evidence in Kampala.',
  1800000, 'monthly', 'Kampala', 'Kampala', 'hybrid', 'mid-level', 'published', 'full-time',
  '2026-12-20 08:00:00+00', '$actor_id', '$actor_id', '2026-12-20 07:00:00+00'
);

INSERT INTO job_listing_applications (
  "jobListingId", "userId", "coverLetter", "resumeFileKey", rating, stage,
  "reviewedBy", "reviewNote", "introducedAt", "stageChangedBy"
)
VALUES (
  '$job_id', '$user_id', 'I have served patients across Kampala and Mukono.', '$resume_key', 4,
  'interested', '$actor_id', 'Evidence reviewed by the KORE desk.', '2026-12-20 09:00:00+00', '$actor_id'
);

INSERT INTO interview_attempts (
  id, "jobListingId", "userId", version, status, "consentVersion", "consentAt", role,
  model, "rubricVersion", questions, answers, "followUps", responses, "submittedAt",
  "scheduledAt", instructions, "scheduledBy", "reviewedAt", "reviewerId", evidence,
  score, decision, reason, feedback
)
VALUES (
  '$interview_id', '$job_id', '$user_id', 1, 'reviewed', 'kore-consent-v1',
  '2026-12-20 09:05:00+00',
  '{"title":"Community Health Nurse","description":"Coordinate community health visits and maintain patient evidence in Kampala.","approvedAt":"2026-12-20T07:00:00.000Z","experienceLevel":"mid-level","city":"Kampala","district":"Kampala","locationRequirement":"hybrid"}'::jsonb,
  'local-fallback', 'kore-practical-v1',
  '[{"criterion":"Triage","prompt":"Describe a safe first response to a community health concern.","rubric":"Names triage, escalation, and documentation."},{"criterion":"Coordination","prompt":"Explain how you would coordinate a Kampala outreach visit.","rubric":"Names stakeholders, timing, and communication."},{"criterion":"Evidence","prompt":"Show how you would record an outcome for a patient visit.","rubric":"Names measurable outcome and evidence source."}]'::jsonb,
  '["I would triage the risk and escalate urgent cases.","I would confirm the outreach route and brief the team.","I would record the outcome in the patient register."]'::jsonb,
  '["What would you escalate first?","Who would you brief?","Which register would you use?"]'::jsonb,
  '["I would document the symptoms and call the clinical lead.","I would brief the facility lead and village health team.","I would use the dated facility register and referral note."]'::jsonb,
  '2026-12-20 09:20:00+00', '2026-12-21 07:00:00+00',
  'Bring one anonymized practical example.', '$actor_id', '2026-12-21 08:00:00+00', '$actor_id',
  '[{"points":4,"evidence":"Explained a safe, documented triage path."},{"points":3,"evidence":"Named the outreach stakeholders and communication steps."},{"points":4,"evidence":"Specified a dated register and referral note as evidence."}]'::jsonb,
  92, 'advance', 'The practical evidence supports the introduction.',
  'Keep using evidence-backed explanations during the next stage.'
);

INSERT INTO hiring_events ("jobListingId", "userId", version, "actorId", kind, message, "scheduledAt")
VALUES
  ('$job_id', '$user_id', 1, '$actor_id', 'schedule', 'Live interview scheduled in Uganda time.', '2026-12-21 07:00:00+00'),
  ('$job_id', '$user_id', 2, '$actor_id', 'interviewed', 'Interview evidence recorded by the reviewer.', NULL);

COMMIT;
SQL

echo "Creating separate fresh restore database..."
docker exec "$container" createdb -U postgres "$target_db"

# This test key is intentionally ephemeral and is never a production recovery key.
backup="$workdir/source.dump.gpg"
passphrase=$(node -p "require('node:crypto').randomBytes(32).toString('hex')")
gpg_options=(--batch --no-options --no-symkey-cache --pinentry-mode loopback --passphrase-fd 3)
docker exec "$container" pg_dump -U postgres --format=custom "$source_db" |
  gpg "${gpg_options[@]}" --symmetric --output "$backup" 3<<<"$passphrase"
[[ -s "$backup" ]] || fail "empty encrypted archive"
restore_started=$SECONDS
gpg "${gpg_options[@]}" --decrypt "$backup" 3<<<"$passphrase" |
  docker exec -i "$container" pg_restore -U postgres --single-transaction --exit-on-error --no-owner --no-privileges -d "$target_db"
unset passphrase

snapshot_table() {
  local database=$1
  local table=$2
  local order_by=$3
  docker exec "$container" psql -X -A -t -v ON_ERROR_STOP=1 -U postgres -d "$database" \
    -c "SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY $order_by), '[]'::jsonb)::text FROM (SELECT * FROM $table) AS t;"
}

snapshot_database() {
  local database=$1
  local output=$2
  : > "$output"
  while IFS='|' read -r table order_by; do
    printf '%s|' "$table" >> "$output"
    snapshot_table "$database" "$table" "$order_by" >> "$output"
    printf '\n' >> "$output"
  done <<'TABLES'
organizations|t."id"
users|t."id"
user_resumes|t."userId"
resume_files|t."key"
job_listings|t."id"
job_listing_applications|t."jobListingId", t."userId"
interview_attempts|t."id"
hiring_events|t."jobListingId", t."userId", t.version
organization_user_settings|t."organizationId", t."userId"
user_notification_settings|t."userId"
drizzle.__drizzle_migrations|t.id
TABLES
}

echo "Comparing restored table contents..."
source_snapshot="$workdir/source.snapshot"
target_snapshot="$workdir/target.snapshot"
snapshot_database "$source_db" "$source_snapshot"
snapshot_database "$target_db" "$target_snapshot"
if ! cmp -s "$source_snapshot" "$target_snapshot"; then
  diff -u "$source_snapshot" "$target_snapshot" >&2 || true
  fail "restored table contents differ from source"
fi

migration_rows() {
  local database=$1
  docker exec "$container" psql -X -A -t -v ON_ERROR_STOP=1 -U postgres -d "$database" \
    -c "SELECT id::text || E'\\t' || hash || E'\\t' || created_at::text FROM drizzle.__drizzle_migrations ORDER BY id;"
}

source_migrations="$workdir/source.migrations"
target_migrations="$workdir/target.migrations"
migration_rows "$source_db" > "$source_migrations"
migration_rows "$target_db" > "$target_migrations"
if ! cmp -s "$source_migrations" "$target_migrations"; then
  diff -u "$source_migrations" "$target_migrations" >&2 || true
  fail "restored drizzle migration rows differ from source"
fi
source_migration_count=$(wc -l < "$source_migrations" | tr -d '[:space:]')
[[ "$source_migration_count" =~ ^[1-9][0-9]*$ ]] || fail "source migration table is empty"

foreign_key_count() {
  local database=$1
  docker exec "$container" psql -X -A -t -v ON_ERROR_STOP=1 -U postgres -d "$database" \
    -c "SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public' AND c.contype = 'f' AND c.convalidated;"
}

invalid_foreign_keys() {
  local database=$1
  docker exec "$container" psql -X -A -t -v ON_ERROR_STOP=1 -U postgres -d "$database" \
    -c "SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public' AND c.contype = 'f' AND NOT c.convalidated;"
}

orphan_counts() {
  local database=$1
  docker exec "$container" psql -X -A -t -v ON_ERROR_STOP=1 -U postgres -d "$database" -c "
    SELECT concat_ws('|',
      (SELECT count(*) FROM job_listing_applications a
        LEFT JOIN users u ON u.\"id\" = a.\"userId\"
        LEFT JOIN job_listings j ON j.\"id\" = a.\"jobListingId\"
        LEFT JOIN resume_files rf ON rf.\"key\" = a.\"resumeFileKey\"
        WHERE u.\"id\" IS NULL OR j.\"id\" IS NULL OR (a.\"resumeFileKey\" IS NOT NULL AND rf.\"key\" IS NULL)),
      (SELECT count(*) FROM user_resumes r LEFT JOIN users u ON u.\"id\" = r.\"userId\" WHERE u.\"id\" IS NULL),
      (SELECT count(*) FROM interview_attempts i LEFT JOIN job_listing_applications a
        ON a.\"jobListingId\" = i.\"jobListingId\" AND a.\"userId\" = i.\"userId\"
        WHERE a.\"jobListingId\" IS NULL),
      (SELECT count(*) FROM hiring_events h LEFT JOIN job_listing_applications a
        ON a.\"jobListingId\" = h.\"jobListingId\" AND a.\"userId\" = h.\"userId\"
        WHERE a.\"jobListingId\" IS NULL)
    );"
}

source_fk_count=$(foreign_key_count "$source_db")
target_fk_count=$(foreign_key_count "$target_db")
[[ "$source_fk_count" =~ ^[1-9][0-9]*$ ]] || fail "source has no validated foreign keys"
[[ "$source_fk_count" == "$target_fk_count" ]] || fail "foreign-key count changed during restore"
[[ "$(invalid_foreign_keys "$target_db")" == "0" ]] || fail "target has an unvalidated foreign key"
[[ "$(orphan_counts "$source_db")" == "0|0|0|0" ]] || fail "source contains orphaned references"
[[ "$(orphan_counts "$target_db")" == "0|0|0|0" ]] || fail "target contains orphaned references"

echo "Checking a restored foreign key rejects an invalid application..."
if docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$target_db" \
  -c "INSERT INTO job_listing_applications (\"jobListingId\", \"userId\") VALUES ('$job_id', 'missing-user-${suffix}');" \
  >"$workdir/fk-check.stdout" 2>"$workdir/fk-check.stderr"; then
  fail "target accepted an application with a missing user foreign key"
fi

echo "Recovery including validation took $((SECONDS - restore_started)) seconds."
echo "Backup/restore drill passed: ${source_migration_count} migrations, ${source_fk_count} validated foreign keys, and all seeded rows match."
