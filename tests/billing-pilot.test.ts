import assert from "node:assert/strict"
import test from "node:test"
import { trialHas } from "../src/services/identity/policy"
import {
  getFeaturedListingLimit,
  getPublishedListingLimit,
  hasReachedListingLimit,
} from "../src/features/jobListings/lib/planLimits"

test("the pilot exposes one standard published vacancy and no featured entitlement", () => {
  const pilotPublished = getPublishedListingLimit({
    post1: true,
    post3: false,
    post15: false,
  })

  assert.equal(pilotPublished, 1)
  assert.equal(getFeaturedListingLimit({ one: false, unlimited: false }), null)
  assert.equal(hasReachedListingLimit(0, pilotPublished), false)
  assert.equal(hasReachedListingLimit(1, pilotPublished), true)
  assert.equal(hasReachedListingLimit(1, null), true)
})

test("higher Clerk entitlements still win without changing the pilot mapping", () => {
  assert.equal(
    getPublishedListingLimit({ post1: true, post3: true, post15: false }),
    3,
  )
  assert.equal(
    getPublishedListingLimit({ post1: true, post3: true, post15: true }),
    15,
  )
  assert.equal(
    getFeaturedListingLimit({ one: true, unlimited: true }),
    Number.POSITIVE_INFINITY,
  )
  assert.equal(hasReachedListingLimit(100, Number.POSITIVE_INFINITY), false)
})

test("trial roles cannot inherit Clerk billing or premium entitlements", () => {
  for (const role of [null, "reviewer", "owner"] as const) {
    assert.equal(
      trialHas(role, { feature: "post_1_job_listing" }),
      role === "owner",
    )
    assert.equal(trialHas(role, { feature: "post_3_job_listings" }), false)
    assert.equal(trialHas(role, { feature: "post_15_job_listings" }), false)
    assert.equal(trialHas(role, { feature: "1_featured_job_listing" }), false)
    assert.equal(
      trialHas(role, { feature: "unlimited_featured_jobs_listings" }),
      false,
    )
  }
})
