import test from "node:test"
import assert from "node:assert/strict"
import { enrolledAdmin, hasAdminFactors } from "../src/features/admin/mfa"

test("admin access requires two verified Clerk session factors", () => {
  for (const value of [undefined, null, [], [0], [0, -1], [-1, 0], [0, NaN], [0, 0.5], [0, 1, 2]]) {
    assert.equal(hasAdminFactors(value), false)
  }
  assert.equal(hasAdminFactors([1, 0]), true)
})

test("administrator must still own an active verified account with an authenticator", () => {
  const user = { id: "user_test", locked: false, banned: false, totpEnabled: true, twoFactorEnabled: true,
    primaryEmailAddress: { verification: { status: "verified" } } }
  assert.equal(enrolledAdmin(user.id, user), true)
  assert.equal(enrolledAdmin(user.id, null), false)
  for (const change of [{ id: "user_other" }, { locked: true }, { banned: true }, { totpEnabled: false },
    { twoFactorEnabled: false }, { primaryEmailAddress: null }, { primaryEmailAddress: { verification: null } },
    { primaryEmailAddress: { verification: { status: "unverified" } } }]) {
    assert.equal(enrolledAdmin(user.id, { ...user, ...change }), false)
  }
})
