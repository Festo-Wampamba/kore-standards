import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import pg from "pg"
import { employerSnapshot, listingPlan, verifiedMember } from "../src/services/identity/employers"
import { setSubscription } from "../scripts/identity-subscription.mjs"
import { syncEmployers } from "../scripts/identity-employers.mjs"
import { connectionString } from "../scripts/identity-readiness.mjs"
import { issuer, staging } from "../src/services/identity/policy"

const id = "org_" + randomUUID().replaceAll("-", "")
const userId = "user_" + randomUUID().replaceAll("-", "")
const member = { role: "org:admin", public_user_data: { user_id: userId },
  permissions: ["org:job_listings:create", "org:billing:manage"] }
const enterprise = { slug: "enterprise", features: [
  { slug: "post_15_job_listings" }, { slug: "unlimited_featured_jobs_listings" },
] }
const free = { slug: "free_org", features: [{ slug: "starter_tier" }] }
function reader(plan = enterprise, status = "active", count = 1) {
  return async (path: string) => {
    if (path.startsWith("organizations?")) return { total_count: 1, data: [{ id }] }
    if (path.includes("memberships")) return { total_count: count, data: [member] }
    return { status, subscription_items: [{ status, plan }] }
  }
}

test("live membership must match and plan limits are explicit, with no trial or billing privileges", async () => {
  const paid = await employerSnapshot(id, reader())
  const basic = await employerSnapshot(id, reader(free))
  assert.deepEqual(listingPlan(paid.slug, paid.features),
    { slug: "enterprise", published: 15, featured: "unlimited" })
  assert.deepEqual(listingPlan(basic.slug, basic.features),
    { slug: "free_org", published: 0, featured: 0 })
  assert.deepEqual(paid.members[0].permissions, ["org:job_listings:create"])
  assert.equal(verifiedMember(paid.members, [], userId, "owner"), null)
  assert.equal(verifiedMember(paid.members, paid.members, "user_other", "owner"), null)
  assert.equal(verifiedMember(paid.members, paid.members, userId, "reviewer"), null)
  await assert.rejects(employerSnapshot(id, reader(enterprise, "past_due")))
  await assert.rejects(employerSnapshot(id, reader(enterprise, "active", 2)))
})

test("Uganda employer migration is retryable and requires linked MFA login", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const client = new pg.Client({ connectionString: connectionString() })
  await client.connect()
  t.after(async () => {
    await client.query("DELETE FROM public.organizations WHERE id=$1", [id])
    await client.query("DELETE FROM users WHERE id=$1", [userId])
    await client.end()
  })
  const email = userId + "@example.invalid"
  await client.query('INSERT INTO users (id,email,name,"imageUrl") VALUES ($1,$2,$3,$4)', [userId,email,"Gulu Owner",""])
  await client.query("INSERT INTO organizations (id,name) VALUES ($1,'Gulu Employer')", [id])
  // Other test files share this disposable database. Scope directory discovery to this fixture.
  await client.query("CREATE TEMP TABLE organizations AS SELECT id FROM public.organizations WHERE id=$1", [id])
  const preview = await syncEmployers(client, reader())
  assert.equal(preview.changes, 1)
  await assert.rejects(syncEmployers(client, reader(free), preview.digest))
  assert.equal((await syncEmployers(client, reader())).changes, 1)
  await syncEmployers(client, reader(), preview.digest)
  assert.equal((await syncEmployers(client, reader())).changes, 0)

  Object.assign(process.env, { APP_URL: staging, KORE_ZITADEL_TRIAL: "true",
    KORE_ZITADEL_LINKING: "true", CLERK_SECRET_KEY: "sk_test_fixture" })
  const { loginWithProfile, organizations, readSession, switchOrganization, userIdFor } = await import("../src/services/identity/store")
  const { listOrganizationMembers } = await import("../src/services/identity/invitations")
  const profile = { issuer, subject: randomUUID(), email, name: "Gulu Owner", mfa: true }
  assert.deepEqual(await organizations(userId), [])
  await client.query('INSERT INTO identity_links ("subjectKey","userId") VALUES ($1,$2)', [userIdFor(issuer, profile.subject), userId])
  await assert.rejects(loginWithProfile({ ...profile, mfa: false }, async () => true))
  const token = await loginWithProfile(profile, async () => true)
  let get = reader()
  t.mock.method(globalThis, "fetch", async (url: string) => Response.json(await get(url)))
  assert.equal((await organizations(userId))[0].id, id)
  await switchOrganization(token, id)
  assert.equal((await readSession(token))?.plan?.published, 15)
  await assert.rejects(listOrganizationMembers(token))
  get = reader(free)
  assert.equal((await readSession(token))?.plan?.published, 15)
  assert.equal((await syncEmployers(client, get)).changes, 0)
  const change = { organizationId: id, revision: 1, plan: "free_org", expiresAt: null }
  await setSubscription(client, change)
  await assert.rejects(setSubscription(client, { ...change, plan: "enterprise" }))
  await assert.rejects(setSubscription(client, { ...change, revision: 2, plan: "unknown" }))
  get = reader(enterprise, "past_due")
  assert.equal((await syncEmployers(client, get)).changes, 0)
  assert.equal((await readSession(token))?.plan?.published, 0)
  await setSubscription(client, { ...change, revision: 2, plan: "enterprise" })
  assert.equal((await readSession(token))?.plan?.featured, "unlimited")
  await setSubscription(client, { ...change, revision: 3, plan: "suspend" })
  assert.deepEqual((await readSession(token))?.features, [])
  await client.query('UPDATE employer_subscriptions SET enabled=true,"expiresAt"=now() WHERE "organizationId"=$1', [id])
  assert.equal((await readSession(token))?.plan?.slug, "inactive")
  await client.query('DELETE FROM employer_subscriptions WHERE "organizationId"=$1', [id])
  assert.equal((await readSession(token))?.plan?.published, 0)
  get = reader(free, "active", 0)
  assert.deepEqual(await organizations(userId), [])
  assert.equal((await readSession(token))?.orgId, null)
})
