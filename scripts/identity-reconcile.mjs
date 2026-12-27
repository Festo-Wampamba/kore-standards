// Staging-only, read-only comparison. Keep identifiers in memory and emit counts only.
import { pathToFileURL } from "node:url"
import pg from "pg"
import { assertSafeTarget, auditSnapshot, connectionString, STAGING_APP_URL } from "./identity-readiness.mjs"

const pageSize = 100
const maxRecords = 10000

export async function directory(get, resource, expected, collect) {
  const ids = new Set()
  const pattern = resource === "users" ? /^user_[a-zA-Z0-9]+$/ : /^org_[a-zA-Z0-9]+$/
  do {
    const response = await get(resource + "?limit=" + pageSize + "&offset=" + ids.size + "&order_by=%2Bcreated_at")
    const rows = resource === "users" ? response : response.data
    if (resource === "organizations") {
      expected ??= response.total_count
      if (expected !== response.total_count) throw new Error("Directory changed")
    }
    if (!Number.isSafeInteger(expected) || expected < 0 || expected > maxRecords ||
        !Array.isArray(rows) || rows.length > pageSize || (!rows.length && ids.size !== expected)) {
      throw new Error("Incomplete directory")
    }
    for (const row of rows) {
      const { id } = row
      if (typeof id !== "string" || !pattern.test(id) || ids.has(id)) throw new Error("Invalid or duplicate directory entry")
      ids.add(id)
      collect?.(row)
    }
  } while (ids.size < expected)
  if (ids.size !== expected) throw new Error("Directory changed")
  return [...ids]
}

export async function readDirectory(get) {
  const users = await directory(get, "users", (await get("users/count")).total_count)
  const organizations = await directory(get, "organizations")
  const billing = { defaultPlan: 0, nonDefaultPlan: 0, unresolved: 0 }
  // Bound external calls during a rehearsal. Unchecked plans always require review.
  for (const id of organizations.slice(0, 50)) {
    const subscription = await get("organizations/" + id + "/billing/subscription")
    const items = subscription.subscription_items
    if (subscription.status !== "active" || !Array.isArray(items) || !items.length ||
        items.some(item => item.status !== "active" || typeof item.plan?.is_default !== "boolean")) {
      billing.unresolved++
    } else if (items.some(item => !item.plan.is_default)) billing.nonDefaultPlan++
    else billing.defaultPlan++
  }
  billing.unresolved += Math.max(0, organizations.length - 50)
  return { users, organizations, billing }
}

export function summarize(directory, counts, database) {
  const blockers = [...database.blockers]
  const add = (code, count) => { if (count) blockers.push({ code, count }) }
  function coverage(resource) {
    const total = directory[resource].length
    const matched = counts[resource]
    const local = database[resource].clerk
    if (!Number.isSafeInteger(matched) || matched < 0 || matched > Math.min(total, local)) {
      throw new Error("Inconsistent database snapshot")
    }
    add(resource + "_missing_from_kore", total - matched)
    add(resource + "_missing_from_clerk", local - matched)
    return { clerk: total, matched, missingFromKore: total - matched, missingFromClerk: local - matched }
  }
  add("non_default_plans_require_review", directory.billing.nonDefaultPlan)
  add("unresolved_plans", directory.billing.unresolved)
  const users = coverage("users")
  const organizations = coverage("organizations")
  const directoryMatched = [users, organizations].every(group =>
    group.missingFromClerk === 0 && group.missingFromKore === 0)
  return { scope: "Clerk Development and KORE staging", users, organizations, directoryMatched,
    billing: directory.billing,
    blockers, reconciled: blockers.length === 0, cutoverAuthorized: false }
}

export function stagingReader(env) {
  assertSafeTarget(env)
  if (env.APP_URL !== STAGING_APP_URL || !env.CLERK_SECRET_KEY?.startsWith("sk_test_")) {
    throw new Error("Expected staging with Clerk Development")
  }
  return async path => {
    const response = await fetch("https://api.clerk.com/v1/" + path, {
      headers: { Authorization: "Bearer " + env.CLERK_SECRET_KEY },
      redirect: "error", signal: AbortSignal.timeout(10000),
    })
    if (!response.ok) throw new Error("Clerk unavailable")
    return response.json()
  }
}

export async function reconcile(env = process.env) {
  const directory = await readDirectory(stagingReader(env))
  const client = new pg.Client({ connectionString: connectionString(env), connectionTimeoutMillis: 5000 })
  await client.connect()
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
    await client.query("SET LOCAL statement_timeout = '10s'")
    const { rows: [counts] } = await client.query(`
      SELECT (SELECT count(*)::int FROM users WHERE id = ANY($1::text[])) AS users,
             (SELECT count(*)::int FROM organizations WHERE id = ANY($2::text[])) AS organizations
    `, [directory.users, directory.organizations])
    const report = await auditSnapshot(client)
    await client.query("ROLLBACK")
    return summarize(directory, counts, report)
  } finally {
    await client.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  reconcile().then(report => {
    console.log(JSON.stringify(report, null, 2))
    process.exitCode = report.reconciled ? 0 : 2
  }).catch(() => {
    console.error("Reconciliation incomplete. Check staging configuration, database schema and Clerk API access.")
    process.exitCode = 1
  })
}
