import test from "node:test"
import assert from "node:assert/strict"
import { assertSafeTarget, audit, buildReadinessReport } from "../scripts/identity-readiness.mjs"

test("migration report accepts deployed staging but rejects production and incomplete coverage", () => {
  const env = { DB_HOST: "postgres", DB_NAME: "kore", NODE_ENV: "production" as const,
    APP_URL: "https://staging.korestandard.com" }
  assert.doesNotThrow(() => assertSafeTarget(env))
  for (const APP_URL of ["", "https://korestandard.com", env.APP_URL + ".invalid"]) {
    assert.throws(() => assertSafeTarget({ ...env, APP_URL }))
  }
  assert.equal(buildReadinessReport({}, { missingTableCount: 1 }).ready, false)
  assert.equal(buildReadinessReport({ user_clerk_unlinked: 1 }).ready, false)
  assert.equal(buildReadinessReport({ organization_clerk: 1 }).ready, false)
  assert.equal(buildReadinessReport({ application_resume_owner_mismatch: 1 }).ready, false)
})

test("read-only identity audit works on the migrated test schema", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async () => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const report = await audit({ ...process.env, APP_URL: "https://staging.korestandard.com" })
  assert.equal(report.audit.readOnly, true)
  assert.equal(report.audit.automaticMigration, false)
  assert.equal(JSON.stringify(report).includes("missing_required_tables"), false)
  assert.equal(JSON.stringify(report).includes("@"), false)
})
