import test from "node:test"
import assert from "node:assert/strict"
import { freshLinkFactors } from "../src/services/identity/linkFreshness"

test("link preflight leaves time for ZITADEL and never bypasses the Clerk proof", () => {
  assert.ok(freshLinkFactors([0, -1], false, 2))
  assert.ok(freshLinkFactors([2, 1], true, 2))
  assert.equal(freshLinkFactors([3, -1], false, 2), false)
  assert.ok(freshLinkFactors([5, 5], true))
  assert.equal(freshLinkFactors([6, 0], true), false)
  for (const ages of [null, [], [0], [0, -1], [-1, 0], [NaN, 0], [0, 6]]) {
    assert.equal(freshLinkFactors(ages, true), false)
  }
})
