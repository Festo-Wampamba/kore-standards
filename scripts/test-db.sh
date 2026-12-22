#!/usr/bin/env bash
# Exercise only a disposable database, never the developer's Compose volume.
set -euo pipefail
export DB_NAME=kore_test DB_HOST=127.0.0.1 DB_USER=postgres
DB_PASSWORD=$(node -p "require('node:crypto').randomBytes(24).toString('hex')")
export DB_PASSWORD
export POSTGRES_PASSWORD="$DB_PASSWORD" POSTGRES_DB="$DB_NAME"
container=$(docker run --rm -d -e POSTGRES_PASSWORD -e POSTGRES_DB -p 127.0.0.1::5432 postgres:16-alpine)
trap 'docker stop "$container" >/dev/null' EXIT
DB_PORT=$(docker port "$container" 5432/tcp | cut -d: -f2)
export DB_PORT
export CLERK_SECRET_KEY=local-test-only CLERK_WEBHOOK_SECRET=local-test-only
for attempt in {1..40}; do
  if docker exec "$container" pg_isready -h 127.0.0.1 -U postgres -d "$DB_NAME" >/dev/null; then
    break
  fi
  sleep 1
done
drizzle-kit migrate
drizzle-kit migrate
RUN_DB_TESTS=1 tsx --test tests/*.test.ts
