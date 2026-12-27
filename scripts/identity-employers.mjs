import { createHash } from "node:crypto"
import { pathToFileURL } from "node:url"
import { isDeepStrictEqual } from "node:util"
import pg from "pg"
import { employerMembers, employerSnapshot, listingPlan } from "../src/services/identity/employers.ts"
import { directory, stagingReader } from "./identity-reconcile.mjs"
import { connectionString } from "./identity-readiness.mjs"

export async function syncEmployers(client, get, apply = /** @type {string | null} */ (null)) {
  const ids = (await directory(get, "organizations")).sort()
  if (!ids.length || ids.length > 50) throw new Error("Unexpected staging size")
  const batch = []
  for (const id of ids) {
    const { rows: [saved] } = await client.query('SELECT snapshot FROM employer_access WHERE "organizationId"=$1', [id])
    const snapshot = saved ? { ...saved.snapshot, members: await employerMembers(id, get) } : await employerSnapshot(id, get)
    batch.push({ id, snapshot })
  }
  await client.query("BEGIN ISOLATION LEVEL SERIALIZABLE" + (apply === null ? " READ ONLY" : ""))
  try {
    await client.query("SET LOCAL statement_timeout = '10s'")
    const local = await client.query("SELECT id FROM organizations WHERE left(id,4)='org_'")
    if (!isDeepStrictEqual(local.rows.map(o => o.id).sort(), ids)) throw new Error("Reconcile directory first")
    const pending = []
    const plans = []
    let memberships = 0
    for (const { id, snapshot } of batch) {
      const { rows: [previous] } = await client.query('SELECT snapshot FROM employer_access WHERE "organizationId"=$1', [id])
      const { rows } = await client.query('SELECT "userId",role FROM organization_memberships WHERE "organizationId"=$1', [id])
      const prior = previous?.snapshot.members ?? []
      if (rows.length !== prior.length || rows.some(r => !prior.some(m => m.userId === r.userId && m.role === r.role))) {
        throw new Error("Unmanaged membership conflict")
      }
      const users = snapshot.members.map(m => m.userId)
      const found = await client.query("SELECT id FROM users WHERE id=ANY($1::text[])", [users])
      if (found.rowCount !== users.length) throw new Error("Missing user")
      memberships += users.length
      const { rows: [grant] } = await client.query('SELECT slug,features,enabled,("expiresAt" IS NULL OR "expiresAt">now()) AS valid FROM employer_subscriptions WHERE "organizationId"=$1', [id])
      if (previous && !grant) throw new Error("Missing KORE subscription")
      const effective = grant ? { ...snapshot, slug: grant.enabled && grant.valid ? grant.slug : "inactive",
        features: grant.enabled && grant.valid ? grant.features : [] } : snapshot
      plans.push(listingPlan(effective.slug, effective.features))
      if (!isDeepStrictEqual(previous?.snapshot, snapshot)) pending.push({ id, before: previous?.snapshot, snapshot })
    }
    const digest = createHash("sha256").update(JSON.stringify({ batch, pending })).digest("hex")
    if (apply !== null) {
      if (digest !== apply) throw new Error("Preview changed")
      for (const { id, snapshot } of pending) {
        await client.query(`INSERT INTO employer_access ("organizationId",snapshot) VALUES ($1,$2)
          ON CONFLICT ("organizationId") DO UPDATE SET snapshot=excluded.snapshot`, [id, snapshot])
        await client.query(`INSERT INTO employer_subscriptions ("organizationId", slug, features)
          VALUES ($1,$2,$3) ON CONFLICT ("organizationId") DO NOTHING`, [id,snapshot.slug,snapshot.features])
        await client.query(`UPDATE identity_sessions SET "organizationId"=NULL WHERE "organizationId"=$1`, [id])
        await client.query('DELETE FROM organization_memberships WHERE "organizationId"=$1', [id])
        for (const { userId, role } of snapshot.members) {
          await client.query('INSERT INTO organization_memberships ("organizationId","userId",role) VALUES ($1,$2,$3)', [id,userId,role])
        }
      }
    }
    await client.query(apply === null ? "ROLLBACK" : "COMMIT")
    return { organizations: batch.length, memberships, plans, changes: pending.length, digest, applied: apply !== null }
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  }
}

async function main(args) {
  if (args.length && (args.length !== 2 || args[0] !== "--apply" || !/^[a-f0-9]{64}$/.test(args[1]))) throw new Error()
  const get = stagingReader(process.env)
  const client = new pg.Client({ connectionString: connectionString(process.env), connectionTimeoutMillis: 5000 })
  await client.connect()
  try {
    console.log(JSON.stringify(await syncEmployers(client, get, args[1])))
  } finally {
    await client.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(() => {
    console.error("Employer sync stopped. Check staging directory, active plans, membership ownership and preview digest.")
    process.exitCode = 1
  })
}
