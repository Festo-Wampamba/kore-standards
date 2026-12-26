import assert from "node:assert/strict"
import test from "node:test"
import { readDirectory, reconcile, summarize } from "../scripts/identity-reconcile.mjs"
import { rollbackScope } from "../scripts/identity-rollback.mjs"
import { staging } from "../src/services/identity/policy"

const config = { NODE_ENV: "test" as const, APP_URL: staging, CLERK_SECRET_KEY: "sk_test_local", DB_NAME: "kore_test", DB_HOST: "localhost" }

test("rollback only acts on an explicitly disabled staging trial or linking flag", async () => {
  const disabled = { ...config, KORE_ZITADEL_TRIAL: "false" }
  assert.equal(rollbackScope(disabled), "trial")
  assert.equal(rollbackScope(config), null)
  assert.equal(rollbackScope({ ...disabled, APP_URL: "https://korestandard.com" }), null)
  assert.equal(rollbackScope({ ...disabled, CLERK_SECRET_KEY: "sk_live_invalid" }), null)
  assert.equal(rollbackScope({ ...config, KORE_ZITADEL_TRIAL: "true", KORE_ZITADEL_LINKING: "false" }), "links")
  await assert.rejects(reconcile({ ...config, CLERK_SECRET_KEY: "sk_live_invalid" }))
})

test("directory comparison paginates, reports both directions and excludes identifiers", async () => {
  const directory = await readDirectory(async (path: string) => {
    if (path === "users/count") return { total_count: 2 }
    if (path.startsWith("users?")) return [{ id: path.includes("offset=0") ? "user_first" : "user_second" }]
    if (path.startsWith("organizations?")) return {
      data: [{ id: "org_private" }, { id: "org_second" }], total_count: 2,
    }
    return path.includes("org_private")
      ? { status: "active", subscription_items: [{ status: "active", plan: { is_default: false } }] }
      : { status: "past_due" }
  })
  const report = summarize(directory, { users: 1, organizations: 0 },
    { users: { clerk: 2 }, organizations: { clerk: 0 }, blockers: [] })
  assert.equal(report.reconciled, false)
  assert.equal(report.cutoverAuthorized, false)
  assert.equal(report.users.missingFromClerk, 1)
  assert.equal(report.users.missingFromKore, 1)
  assert.equal(report.billing.nonDefaultPlan, 1)
  assert.equal(report.billing.unresolved, 1)
  assert.doesNotMatch(JSON.stringify(report), /user_first|org_private/)
})

test("missing pages and repeated directory IDs fail closed", async () => {
  for (const page of [[], [{ id: "user_repeat" }]]) {
    await assert.rejects(readDirectory(async (path: string) => path === "users/count" ? { total_count: 2 } : page))
  }
})
