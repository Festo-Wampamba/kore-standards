#!/usr/bin/env bash
# Pass a built KORE runtime image. No real database, accounts or published ports.
set -euo pipefail
image=${1:?Supply the local KORE runtime image ID}
docker image inspect "$image" >/dev/null
script=$(realpath "$(dirname "$0")/assessment-pilot.ts")
export POSTGRES_DB=kore_assessment_synthetic_test
export POSTGRES_PASSWORD
POSTGRES_PASSWORD=$(openssl rand -hex 24)
export DB_PASSWORD="$POSTGRES_PASSWORD"
db=$(docker run --rm -d --network none --memory 384m -e POSTGRES_DB -e POSTGRES_PASSWORD postgres:16-alpine)
trap 'docker stop -t 2 "$db" >/dev/null' EXIT
for _ in {1..40}; do
  if docker exec "$db" pg_isready -h 127.0.0.1 -U postgres -d "$POSTGRES_DB" >/dev/null; then break; fi
  sleep 1
done
docker run --rm --network "container:$db" --memory 1g --cpus 1 \
  -e DB_HOST=127.0.0.1 -e DB_USER=postgres -e DB_PORT=5432 -e DB_PASSWORD -e DB_NAME="$POSTGRES_DB" \
  -e CLERK_SECRET_KEY=synthetic-only -e CLERK_WEBHOOK_SECRET=synthetic-only \
  --mount "type=bind,src=$script,dst=/app/scripts/assessment-pilot.ts,readonly" \
  "$image" sh -ec 'node_modules/.bin/drizzle-kit migrate >/dev/null && node_modules/.bin/tsx scripts/assessment-pilot.ts'
