import assert from "node:assert/strict"
import test from "node:test"

test("Kampala availability rejects injected owners, invalid dates and external time zones", async () => {
  const {planSchema} = await import("../src/features/recruitment/plan-input")
  const form = {action:"availability",first:"2099-05-18T09:30",second:"",third:""}
  assert.ok(planSchema.safeParse(form).success)
  for (const patch of [{candidateId:"other"},{mail:"true"},{first:"2099-02-31T11:00"},
    {first:"2099-05-18T09:30Z"},{first:"2099-05-18T09:30+00:00"}]) {
    assert.equal(planSchema.safeParse({...form,...patch}).success,false)
  }
  const pool = {action:"save_pool",candidateId:"candidate",pool:"Entebbe finance"}
  assert.ok(planSchema.safeParse(pool).success)
  for (const patch of [{orgId:"other"},{pool:""},{pool:"x".repeat(49)},{pool:"user@example.org"}]) {
    assert.equal(planSchema.safeParse({...pool,...patch}).success,false)
  }
})
