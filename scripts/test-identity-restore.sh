#!/usr/bin/env bash
# Exercise an identity-aware disposable PostgreSQL backup/restore drill.
# Never connect this test to the configured database or any remote service.
set -Eeuo pipefail

export LC_ALL=C
umask 077
repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)
cd "$repo_root"

if ! command -v docker >/dev/null 2>&1; then
  echo "test-identity-restore: docker is required" >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "test-identity-restore: docker daemon is unavailable" >&2
  exit 1
fi
if ! command -v gpg >/dev/null 2>&1; then
  echo "test-identity-restore: gpg is required" >&2
  exit 1
fi

node_bin=${NODE_BIN:-}
if [[ -z "$node_bin" ]]; then
  node_bin=$(command -v node || true)
fi
if [[ -z "$node_bin" || ! -x "$node_bin" ]]; then
  echo "test-identity-restore: node is required (set NODE_BIN to a pinned executable if needed)" >&2
  exit 1
fi
node_bin=$(readlink -f "$node_bin")
export PATH="${node_bin%/*}:$PATH"

drizzle_kit=${DRIZZLE_KIT:-}
if [[ -z "$drizzle_kit" ]]; then
  drizzle_kit=$(command -v drizzle-kit || true)
fi
if [[ -z "$drizzle_kit" && -x "$repo_root/node_modules/.bin/drizzle-kit" ]]; then
  drizzle_kit="$repo_root/node_modules/.bin/drizzle-kit"
fi
if [[ -z "$drizzle_kit" || ! -x "$drizzle_kit" ]]; then
  echo "test-identity-restore: drizzle-kit is required" >&2
  exit 1
fi

workdir=$(mktemp -d "${TMPDIR:-/tmp}/kore-identity-restore.XXXXXX")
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
  echo "test-identity-restore: $*" >&2
  exit 1
}

suffix=$($node_bin -p "require('node:crypto').randomBytes(8).toString('hex')")
source_db="kore_identity_restore_source_${suffix}"
target_db="kore_identity_restore_target_${suffix}"
db_password=$($node_bin -p "require('node:crypto').randomBytes(24).toString('hex')")
org_id="identity-restore-org-${suffix}"
owner_id="zitadel_identity-restore-owner-${suffix}"
candidate_id="identity-restore-candidate-${suffix}"
owner_email="owner.${suffix}@example.invalid"
candidate_email="candidate.${suffix}@example.invalid"
job_id=$($node_bin -p "require('node:crypto').randomUUID()")
interview_id=$($node_bin -p "require('node:crypto').randomUUID()")
resume_key="identity-resume-${suffix}"
actor_id="identity-restore-actor-${suffix}"
subject_key="https://auth-staging.invalid|identity-subject-${suffix}"
state_hash=$($node_bin -p "require('node:crypto').randomBytes(32).toString('hex')")
invitation_hash=$($node_bin -p "require('node:crypto').randomBytes(32).toString('hex')")
owner_token=$($node_bin -p "require('node:crypto').randomBytes(32).toString('base64url')")
candidate_token=$($node_bin -p "require('node:crypto').randomBytes(32).toString('base64url')")
owner_token_hash=$(printf '%s' "$owner_token" | sha256sum | awk '{print $1}')
candidate_token_hash=$(printf '%s' "$candidate_token" | sha256sum | awk '{print $1}')
unset owner_token candidate_token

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
export CLERK_SECRET_KEY=local-identity-restore CLERK_WEBHOOK_SECRET=local-identity-restore

ready=0
for _ in {1..60}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d "$source_db" >/dev/null 2>&1; then
    ready=1
    break
  fi
  sleep 1
done
(( ready == 1 )) || fail "disposable PostgreSQL did not become ready"

echo "Migrating fresh identity restore source database with drizzle-kit..."
"$drizzle_kit" migrate

echo "Seeding synthetic KORE identity and recruitment data..."
docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$source_db" <<SQL
BEGIN;

INSERT INTO organizations (id, name, "imageUrl", "verifiedAt", "verifiedBy")
VALUES ('$org_id', 'Kampala Evidence Cooperative', NULL, '2026-12-20 07:00:00+00', '$actor_id');

INSERT INTO users (id, name, email, "imageUrl")
VALUES
  ('$owner_id', 'Restore Owner', '$owner_email', ''),
  ('$candidate_id', 'Amina Restore Candidate', '$candidate_email', '');

INSERT INTO user_notification_settings ("userId", "newJobEmailNotifications")
VALUES ('$owner_id', true), ('$candidate_id', false);

INSERT INTO organization_memberships ("userId", "organizationId", role)
VALUES ('$owner_id', '$org_id', 'owner'), ('$candidate_id', '$org_id', 'reviewer');

INSERT INTO organization_user_settings (
  "userId", "organizationId", "newApplicationEmailNotification", "minimumRating"
)
VALUES ('$owner_id', '$org_id', true, 3);

INSERT INTO identity_links ("subjectKey", "userId")
VALUES ('$subject_key', '$candidate_id');

INSERT INTO identity_link_requests ("stateHash", "userId", "clerkSessionId", "expiresAt")
VALUES ('$state_hash', '$candidate_id', 'sess_identity_restore_${suffix}', now() + interval '1 day');

INSERT INTO organization_invitations (
  "tokenHash", "organizationId", "inviterId", email, role, "expiresAt"
)
VALUES (
  '$invitation_hash', '$org_id', '$owner_id', 'reviewer.${suffix}@example.invalid', 'reviewer',
  now() + interval '1 day'
);

INSERT INTO identity_sessions ("tokenHash", "userId", "organizationId", "expiresAt")
VALUES
  ('$owner_token_hash', '$owner_id', '$org_id', now() + interval '1 day'),
  ('$candidate_token_hash', '$candidate_id', '$org_id', now() + interval '1 day');

INSERT INTO resume_files (key, "userId", content)
VALUES ('$resume_key', '$candidate_id', decode('255044462d312e370a4944454e544954592d524553554d45', 'hex'));

INSERT INTO user_resumes ("userId", "resumeFileUrl", "resumeFileKey", "aiSummary", "summaryState")
VALUES (
  '$candidate_id', '/api/resume', '$resume_key',
  'Registered nurse with Kampala community health experience.', 'ready'
);

INSERT INTO job_listings (
  id, "organizationId", title, description, wage, "wageInterval", city, district,
  "locationRequirement", "experienceLevel", status, type, "postedAt",
  "reviewerId", "approvedBy", "approvedAt"
)
VALUES (
  '$job_id', '$org_id', 'Community Health Nurse',
  'Coordinate community health visits and maintain patient evidence in Kampala.',
  1800000, 'monthly', 'Kampala', 'Kampala', 'hybrid', 'mid-level', 'published', 'full-time',
  '2026-12-20 08:00:00+00', '$owner_id', '$owner_id', '2026-12-20 07:00:00+00'
);

INSERT INTO job_listing_applications (
  "jobListingId", "userId", "coverLetter", "resumeFileKey", rating, stage,
  "reviewedBy", "reviewNote", "introducedAt", "stageChangedBy"
)
VALUES (
  '$job_id', '$candidate_id', 'I have served patients across Kampala and Mukono.', '$resume_key', 4,
  'interested', '$owner_id', 'Evidence reviewed by the KORE desk.', '2026-12-20 09:00:00+00', '$owner_id'
);

INSERT INTO interview_attempts (
  id, "jobListingId", "userId", version, status, "consentVersion", "consentAt", role,
  model, "rubricVersion", questions, answers, "followUps", responses, "submittedAt",
  "scheduledAt", instructions, "scheduledBy", "reviewedAt", "reviewerId", evidence,
  score, decision, reason, feedback
)
VALUES (
  '$interview_id', '$job_id', '$candidate_id', 1, 'reviewed', 'kore-consent-v1',
  '2026-12-20 09:05:00+00',
  '{"title":"Community Health Nurse","description":"Coordinate community health visits and maintain patient evidence in Kampala.","approvedAt":"2026-12-20T07:00:00.000Z","experienceLevel":"mid-level","city":"Kampala","district":"Kampala","locationRequirement":"hybrid"}'::jsonb,
  'local-fallback', 'kore-practical-v1',
  '[{"criterion":"Triage","prompt":"Describe a safe first response to a community health concern.","rubric":"Names triage, escalation, and documentation."}]'::jsonb,
  '["I would triage the risk and escalate urgent cases."]'::jsonb,
  '["What would you escalate first?"]'::jsonb,
  '["I would document the symptoms and call the clinical lead."]'::jsonb,
  '2026-12-20 09:20:00+00', '2026-12-21 07:00:00+00',
  'Bring one anonymized practical example.', '$owner_id', '2026-12-21 08:00:00+00', '$owner_id',
  '[{"points":4,"evidence":"Explained a safe, documented triage path."}]'::jsonb,
  92, 'advance', 'The practical evidence supports the introduction.',
  'Keep using evidence-backed explanations during the next stage.'
);

INSERT INTO hiring_events ("jobListingId", "userId", version, "actorId", kind, message, "scheduledAt")
VALUES
  ('$job_id', '$candidate_id', 1, '$owner_id', 'schedule', 'Local identity restore drill scheduled.', '2026-12-21 07:00:00+00'),
  ('$job_id', '$candidate_id', 2, '$owner_id', 'interviewed', 'Synthetic interview evidence recorded.', NULL);

COMMIT;
SQL

echo "Creating separate fresh restore database..."
docker exec "$container" createdb -U postgres "$target_db"

backup="$workdir/source.dump.gpg"
passphrase=$($node_bin -p "require('node:crypto').randomBytes(32).toString('hex')")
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
user_notification_settings|t."userId"
organization_user_settings|t."organizationId", t."userId"
organization_memberships|t."organizationId", t."userId"
identity_links|t."subjectKey"
job_listings|t."id"
job_listing_applications|t."jobListingId", t."userId"
interview_attempts|t."id"
hiring_events|t."jobListingId", t."userId", t.version
TABLES
}

ephemeral_counts() {
  local database=$1
  docker exec "$container" psql -X -A -t -v ON_ERROR_STOP=1 -U postgres -d "$database" -c \
    "SELECT format('%s|%s|%s',
      (SELECT count(*) FROM identity_sessions),
      (SELECT count(*) FROM identity_link_requests),
      (SELECT count(*) FROM organization_invitations));"
}

echo "Checking the restored ephemeral identity rows before revocation..."
source_ephemeral=$(ephemeral_counts "$source_db")
target_ephemeral=$(ephemeral_counts "$target_db")
[[ "$source_ephemeral" == "2|1|1" ]] || fail "unexpected synthetic source identity rows: $source_ephemeral"
[[ "$target_ephemeral" == "$source_ephemeral" ]] || fail "restored ephemeral identity rows differ: $target_ephemeral"

echo "Running bounded restored session-membership reads..."
DB_USER=postgres DB_PASSWORD="$db_password" DB_HOST=127.0.0.1 DB_PORT="$db_port" DB_NAME="$target_db" \
  IDENTITY_LOAD_TOKEN_HASH="$candidate_token_hash" \
  IDENTITY_LOAD_EXPECTED_USER_ID="$candidate_id" \
  IDENTITY_LOAD_EXPECTED_ORG_ID="$org_id" \
  IDENTITY_LOAD_EXPECTED_ROLE=reviewer IDENTITY_LOAD_ITERATIONS="${IDENTITY_LOAD_ITERATIONS:-200}" \
  "$node_bin" scripts/test-identity-load.mjs

echo "Revoking restored sessions, link requests, and organization invitations..."
run_rollback() {
  DB_NAME="$target_db" APP_URL=https://staging.korestandard.com CLERK_SECRET_KEY=sk_test_restore \
    KORE_ZITADEL_TRIAL="$1" KORE_ZITADEL_LINKING="$2" "$node_bin" scripts/identity-rollback.mjs
}
run_rollback true true
[[ "$(ephemeral_counts "$target_db")" == "$source_ephemeral" ]] || fail "active pilot lost credentials"
run_rollback true false
[[ "$(ephemeral_counts "$target_db")" == "1|0|1" ]] || fail "link rollback did not isolate linked sessions"
run_rollback false false
run_rollback false false # safe to repeat after a restart

target_after_revoke=$(ephemeral_counts "$target_db")
[[ "$target_after_revoke" == "0|0|0" ]] || fail "restored ephemeral identity rows were not fully revoked: $target_after_revoke"
[[ "$(ephemeral_counts "$source_db")" == "$source_ephemeral" ]] || fail "target revocation changed the source database"

echo "Comparing durable restored table contents..."
source_snapshot="$workdir/source.snapshot"
target_snapshot="$workdir/target.snapshot"
snapshot_database "$source_db" "$source_snapshot"
snapshot_database "$target_db" "$target_snapshot"
if ! cmp -s "$source_snapshot" "$target_snapshot"; then
  diff -u "$source_snapshot" "$target_snapshot" >&2 || true
  fail "durable restored table contents differ from source"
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
        WHERE a.\"jobListingId\" IS NULL),
      (SELECT count(*) FROM identity_links l LEFT JOIN users u ON u.\"id\" = l.\"userId\" WHERE u.\"id\" IS NULL),
      (SELECT count(*) FROM identity_sessions s
        LEFT JOIN users u ON u.\"id\" = s.\"userId\"
        LEFT JOIN organizations o ON o.\"id\" = s.\"organizationId\"
        WHERE u.\"id\" IS NULL OR (s.\"organizationId\" IS NOT NULL AND o.\"id\" IS NULL)),
      (SELECT count(*) FROM identity_link_requests r LEFT JOIN users u ON u.\"id\" = r.\"userId\" WHERE u.\"id\" IS NULL),
      (SELECT count(*) FROM organization_invitations i
        LEFT JOIN organizations o ON o.\"id\" = i.\"organizationId\"
        LEFT JOIN users u ON u.\"id\" = i.\"inviterId\"
        WHERE o.\"id\" IS NULL OR u.\"id\" IS NULL)
    );"
}

source_fk_count=$(foreign_key_count "$source_db")
target_fk_count=$(foreign_key_count "$target_db")
[[ "$source_fk_count" =~ ^[1-9][0-9]*$ ]] || fail "source has no validated foreign keys"
[[ "$source_fk_count" == "$target_fk_count" ]] || fail "foreign-key count changed during restore"
[[ "$(invalid_foreign_keys "$target_db")" == "0" ]] || fail "target has an unvalidated foreign key"
[[ "$(orphan_counts "$source_db")" == "0|0|0|0|0|0|0|0" ]] || fail "source contains orphaned references"
[[ "$(orphan_counts "$target_db")" == "0|0|0|0|0|0|0|0" ]] || fail "target contains orphaned references"

echo "Checking a restored foreign key rejects an invalid invitation reference..."
if docker exec "$container" psql -X -v ON_ERROR_STOP=1 -U postgres -d "$target_db" \
  -c "INSERT INTO organization_invitations (\"tokenHash\", \"organizationId\", \"inviterId\", email, role, \"expiresAt\") VALUES ('invalid-${suffix}', 'missing-org-${suffix}', '$owner_id', 'invalid@example.invalid', 'reviewer', now() + interval '1 day');" \
  >"$workdir/fk-check.stdout" 2>"$workdir/fk-check.stderr"; then
  fail "target accepted an invitation with a missing organization foreign key"
fi

echo "Recovery including identity revocation and load validation took $((SECONDS - restore_started)) seconds."
echo "Identity backup/restore drill passed: ${source_migration_count} migrations, ${source_fk_count} validated foreign keys, durable identity rows match, and all ephemeral credentials were revoked in the restored target."
