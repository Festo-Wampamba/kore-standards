import assert from "node:assert/strict"
import test from "node:test"
import { issuer, staging, trialEnabled, trialHas, trialProfile } from "../src/services/identity/policy"
import { finishLogin } from "../src/services/identity/oidc"

test("trial requires both explicit enablement and the exact staging origin", t => {
  const env = { ...process.env }
  t.after(() => { process.env = env })
  process.env.APP_URL = staging
  delete process.env.KORE_ZITADEL_TRIAL
  assert.equal(trialEnabled(), false)
  process.env.KORE_ZITADEL_TRIAL = "true"
  assert.equal(trialEnabled(), true)
  for (const origin of ["https://korestandard.com", staging + ".invalid", "http://localhost:3000"]) {
    process.env.APP_URL = origin
    assert.equal(trialEnabled(), false)
  }
})

test("only verified, allowlisted staging identities can provision a profile", () => {
  const claims = { iss: issuer, sub: "405707351014768643", email: "test@example.invalid", name: "Tester", email_verified: true }
  assert.equal(trialProfile(claims)?.subject, claims.sub)
  for (const invalid of [{iss: staging}, {sub:"unlisted"}, {email_verified:false}, {email_verified:"true"}, {email:""}, {name:null}]) {
    assert.equal(trialProfile({ ...claims, ...invalid }), null)
  }
})

test("organization role grants no Clerk billing or KORE verification rights", () => {
  for (const role of [null, "reviewer", "owner"] as const) {
    assert.equal(trialHas(role, {permission:"org:job_listings:create"}), role === "owner")
    assert.equal(trialHas(role, {permission:"org:job_listing_applications:change_rating"}), !!role)
    assert.equal(trialHas(role, {feature:"post_1_job_listing"}), role === "owner")
    assert.equal(trialHas(role, {feature:"post_15_job_listings"}), false)
    assert.equal(trialHas(role, {permission:"org:verify"}), false)
    assert.equal(trialHas(role, {feature:"1_featured_job_listing"}), false)
  }
})

test("expired, cancelled, malformed and cross-browser callbacks never exchange a code", async () => {
  const state = "s".repeat(43)
  const flow = { state, nonce: "n".repeat(43), verifier: "v".repeat(43), expires: Date.now()+60000 }
  for (const search of ["?state=wrong&code=x", "?state="+state, "?state="+state+"&code=x&error=denied"]) {
    assert.equal(await finishLogin(search, JSON.stringify(flow)), null)
  }
  assert.equal(await finishLogin("?state="+state+"&code=x",JSON.stringify({...flow, expires:1})), null)
  await assert.rejects(finishLogin("","{}"))
})
