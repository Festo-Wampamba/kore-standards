import { pathToFileURL } from "node:url"
import pg from "pg"
import { z } from "zod"
import { assertSafeTarget, connectionString, STAGING_APP_URL } from "./identity-readiness.mjs"

const catalog = {
  free_org: ["job_listings", "starter_tier", "job_listing_applications"],
  enterprise: ["post_15_job_listings", "unlimited_featured_jobs_listings", "job_listings",
    "job_listing_applications", "create_job_listings", "manage_applicant_workflow"],
}
const change = z.object({
  organizationId: z.string().regex(/^org_[a-zA-Z0-9]+$/),
  revision: z.number().int().positive(),
  plan: z.enum(["free_org", "enterprise", "suspend"]),
  expiresAt: z.string().datetime().nullable(),
}).strict()

// Operator-only, one tenant per change. Require a known revision to prevent lost updates.
export async function setSubscription(client, input) {
  const { organizationId, revision, plan, expiresAt } = change.parse(input)
  if (expiresAt && (plan === "suspend" || Date.parse(expiresAt) <= Date.now())) throw new Error("Invalid expiry")
  const result = await client.query(`UPDATE employer_subscriptions s
    SET enabled=$3, slug=CASE WHEN $3 THEN $4 ELSE slug END,
        features=CASE WHEN $3 THEN $5::varchar[] ELSE features END,
        "expiresAt"=CASE WHEN $3 THEN $6::timestamptz ELSE "expiresAt" END,
        revision=revision+1, "updatedAt"=now()
    WHERE "organizationId"=$1 AND revision=$2
      AND EXISTS (SELECT 1 FROM employer_access a WHERE a."organizationId"=s."organizationId")
    RETURNING revision,slug,enabled,"expiresAt"`,
    [organizationId, revision, plan !== "suspend", plan, catalog[plan] ?? [], expiresAt])
  if (result.rowCount !== 1) throw new Error("Unknown employer or stale revision")
  return result.rows[0]
}

async function main() {
  assertSafeTarget(process.env)
  if (process.env.APP_URL !== STAGING_APP_URL) throw new Error()
  let input = ""
  for await (const chunk of process.stdin) input += chunk
  const client = new pg.Client({ connectionString: connectionString() })
  await client.connect()
  try {
    console.log(JSON.stringify(await setSubscription(client, JSON.parse(input))))
  } finally {
    await client.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error("Subscription unchanged or unconfirmed. Check staging, revision and plan before retrying.")
    process.exitCode = 1
  })
}
