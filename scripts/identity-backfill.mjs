// Repair missing webhook projections only. Membership, billing and account linking
// are separate authority boundaries and are never written by this command.
import { pathToFileURL } from "node:url"
import { createHash } from "node:crypto"
import pg from "pg"
import { z } from "zod"
import { connectionString } from "./identity-readiness.mjs"
import { directory, stagingReader } from "./identity-reconcile.mjs"

const common = z.object({
  image_url: z.string().nullish(),
  created_at: z.number().int().positive(),
  updated_at: z.number().int().positive(),
})
const person = common.extend({
  id: z.string().regex(/^user_[A-Za-z0-9]+$/),
  first_name: z.string().nullish(),
  last_name: z.string().nullish(),
  primary_email_address_id: z.string().min(1),
  email_addresses: z.array(z.object({
    id: z.string(), email_address: z.string(), verification: z.object({ status: z.string() }).nullish(),
  })),
  banned: z.boolean().optional(),
  locked: z.boolean().optional(),
})
const employer = common.extend({
  id: z.string().regex(/^org_[A-Za-z0-9]+$/), name: z.string().trim().min(1),
})

/** @param {false|string} [apply] A reviewed digest for CLI writes. */
export async function backfill(client, records, apply = false) {
  const users = records.users.map(raw => {
    const u = person.parse(raw)
    const primary = u.email_addresses.find(address => address.id === u.primary_email_address_id)
    if (u.locked || u.banned || primary?.verification?.status !== "verified") {
      throw new Error("Account requires manual review")
    }
    const email = z.email().parse(primary.email_address.trim())
    const name = [u.first_name, u.last_name].filter(Boolean).join(" ").trim() || email
    return { id: u.id, email, name, image: u.image_url ?? "", created: new Date(u.created_at), updated: new Date(u.updated_at) }
  })
  const organizations = records.organizations.map(raw => employer.parse(raw))
  if (new Set(users.map(u => u.email.toLowerCase())).size !== users.length ||
      new Set(users.map(u => u.id)).size !== users.length ||
      new Set(organizations.map(o => o.id)).size !== organizations.length) throw new Error("Duplicate directory entry")
  await client.query(apply ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
  try {
    await client.query("SET LOCAL lock_timeout = '3s'")
    await client.query("SET LOCAL statement_timeout = '10s'")
    if (apply) await client.query("LOCK TABLE users, organizations IN SHARE ROW EXCLUSIVE MODE")
    const missing = []
    for (const u of users) {
      const { rows } = await client.query(
        "SELECT id, email FROM users WHERE id = $1 OR lower(email) = lower($2)", [u.id, u.email])
      if (!rows.length) missing.push(u)
      else if (rows.length !== 1 || rows[0].id !== u.id || rows[0].email.toLowerCase() !== u.email.toLowerCase()) {
        throw new Error("Identity conflict")
      }
    }
    const { rows } = await client.query("SELECT id FROM organizations WHERE id = ANY($1::text[])", [organizations.map(o => o.id)])
    const stored = new Set(rows.map(row => row.id))
    const absent = organizations.filter(o => !stored.has(o.id))
    const plan = createHash("sha256").update(JSON.stringify([missing, absent])).digest("hex")
    if (apply) {
      if (apply !== plan) throw new Error("Directory changed since preview")
      for (const u of missing) {
        await client.query(`INSERT INTO users (id, email, name, "imageUrl", "createdAt", "updatedAt")
          VALUES ($1,$2,$3,$4,$5,$6)`, [u.id, u.email, u.name, u.image, u.created, u.updated])
        await client.query('INSERT INTO user_notification_settings ("userId", "newJobEmailNotifications") VALUES ($1,false)', [u.id])
      }
      for (const org of absent) {
        await client.query(`INSERT INTO organizations (id,name,"imageUrl","createdAt","updatedAt")
          VALUES ($1,$2,$3,$4,$5)`, [org.id, org.name, org.image_url ?? null, new Date(org.created_at), new Date(org.updated_at)])
      }
    }
    await client.query(apply ? "COMMIT" : "ROLLBACK")
    return { mode: apply ? "applied" : "preview", users: missing.length, organizations: absent.length, plan }
  } catch (error) {
    await client.query("ROLLBACK")
    throw error
  }
}

export async function repair(env, args) {
  const get = stagingReader(env)
  if (args.length && (args.length !== 2 || args[0] !== "--apply" || !/^[a-f0-9]{64}$/.test(args[1]))) {
    throw new Error("Expected --apply and preview digest")
  }
  if (args.length && (env.DB_HOST !== "postgres" || env.DB_NAME !== "kore" || env.DB_USER !== "kore")) {
    throw new Error("Apply only from the staging web service")
  }
  const users = [], organizations = []
  await directory(get, "users", (await get("users/count")).total_count, row => users.push(row))
  await directory(get, "organizations", undefined, row => organizations.push(row))
  if (users.length + organizations.length > 100) throw new Error("Staging repair limit exceeded")
  const client = new pg.Client({ connectionString: connectionString(env), connectionTimeoutMillis: 5000 })
  await client.connect()
  try {
    return await backfill(client, { users, organizations }, args[1] ?? false)
  } finally {
    await client.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  repair(process.env, process.argv.slice(2)).then(result => console.log(JSON.stringify(result))).catch(() => {
    console.error("Clerk repair stopped. Check staging, verified primary addresses, ID conflicts and the preview digest.")
    process.exitCode = 1
  })
}
