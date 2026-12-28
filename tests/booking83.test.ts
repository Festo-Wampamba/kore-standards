import assert from "node:assert/strict"
import test from "node:test"

test("a booking response cannot replace the employer's time or skip a version", {skip:process.env.RUN_DB_TESTS !== "1"}, async () => {
  const { changeSchema, activeAppointment } = await import("../src/features/recruitment/workflow")
  const reply = {candidateId:"example", action:"confirm", version:"2"}
  assert.ok(changeSchema.safeParse(reply).success)
  for (const fields of [{version:""}, {version:"-1"}, {scheduledAt:"2099-01-01T12:00"}, {action:"request_change"}]) {
    assert.equal(changeSchema.safeParse({...reply,...fields}).success, false)
  }
  const scheduledAt = new Date("2099-01-01T06:00:00Z")
  const scheduled = {kind:"schedule",scheduledAt} as const
  for (const kind of ["candidate_confirmed","candidate_change_requested"] as const) {
    assert.equal(activeAppointment([{kind, scheduledAt},scheduled]),scheduledAt)
  }
  for (const kind of ["cancel","interviewed","denied","hired"] as const) {
    assert.equal(activeAppointment([{kind, scheduledAt:null},scheduled]),null)
  }
})
