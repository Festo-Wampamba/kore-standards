// Run after migration and before starting the staging web service.
// Never delete durable identity links, applicant records, or Clerk sessions.
import pg from "pg"
import { pathToFileURL } from "node:url"
import { assertSafeTarget, connectionString, STAGING_APP_URL } from "./identity-readiness.mjs"

export function rollbackScope(env) {
  if (env.APP_URL !== STAGING_APP_URL || !env.CLERK_SECRET_KEY?.startsWith("sk_test_")) return null
  if (env.KORE_ZITADEL_TRIAL === "false") return "trial"
  if (env.KORE_ZITADEL_TRIAL === "true" && env.KORE_ZITADEL_LINKING === "false") return "links"
  return null
}

export async function rollback(env) {
  const scope = rollbackScope(env)
  if (!scope) return
  assertSafeTarget(env)
  const db = new pg.Client({ connectionString: connectionString(env), connectionTimeoutMillis: 5000 })
  await db.connect()
  try {
    await db.query("BEGIN")
    await db.query("SET LOCAL lock_timeout = '3s'")
    await db.query("SET LOCAL statement_timeout = '15s'")
    const sessions = await db.query(scope === "trial"
      ? "DELETE FROM identity_sessions"
      : `DELETE FROM identity_sessions WHERE left("userId", 8) <> 'zitadel_'`)
    const requests = await db.query("DELETE FROM identity_link_requests")
    const invitations = scope === "trial" ? await db.query("DELETE FROM organization_invitations") : null
    await db.query("COMMIT")
    return { scope, sessions: sessions.rowCount, requests: requests.rowCount, invitations: invitations?.rowCount ?? 0 }
  } catch (error) {
    await db.query("ROLLBACK")
    throw error
  } finally {
    await db.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  rollback(process.env).then(result => {
    if (result) console.log(JSON.stringify({ revoked: result }))
  }).catch(() => {
    console.error("Trial rollback failed. Check the staging database before re-enabling the trial.")
    process.exitCode = 1
  })
}
