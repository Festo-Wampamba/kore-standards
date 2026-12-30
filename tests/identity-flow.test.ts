import assert from "node:assert/strict"
import test from "node:test"
import { NextRequest, NextResponse } from "next/server"
import { clearFlows, consumeFlow, saveFlow } from "../src/services/identity/flowCookies"
import { flowCookie, staging } from "../src/services/identity/policy"

const a = "a".repeat(43), b = "b".repeat(43)
function request(state: string, cookies: { name: string; value: string }[]) {
  const req = new NextRequest(staging + "/auth/trial/callback?state=" + state)
  for (const c of cookies) req.cookies.set(c.name, c.value)
  return req
}

test("parallel social and link sign-ins keep separate browser proofs and clear on logout", () => {
  const first = new NextResponse(), second = new NextResponse()
  saveFlow(request(a, []), first, a, "first", 600)
  saveFlow(request(b, first.cookies.getAll()), second, b, "second", 300)
  const both = [...first.cookies.getAll(), ...second.cookies.getAll()]
  assert.ok(both.every(c => c.httpOnly && c.secure && c.sameSite === "lax" && c.path === "/"))
  assert.deepEqual(both.map(c => c.maxAge), [600, 300])
  const cancelled = new NextResponse()
  assert.equal(consumeFlow(request(a, both), cancelled), "first")
  assert.deepEqual(cancelled.cookies.getAll().map(c => c.name), [both[0].name])
  assert.equal(consumeFlow(request(b, both), new NextResponse()), "second")
  const logout = new NextResponse()
  clearFlows(request(a, both), logout)
  assert.deepEqual(logout.cookies.getAll().map(c => c.maxAge), [0, 0])
})

test("unknown or repeated state cannot consume another flow, including a legacy cookie", () => {
  const legacy = [{ name: flowCookie, value: JSON.stringify({state:a}) }]
  for (const state of [b, a + "&state=" + b, ""]) {
    const response = new NextResponse()
    assert.equal(consumeFlow(request(state, legacy), response), undefined)
    assert.equal(response.cookies.getAll().length, 0)
  }
  assert.equal(consumeFlow(request(a, legacy), new NextResponse()), legacy[0].value)
})

test("a fifth attempt retires the oldest outstanding flow", () => {
  const old = Array.from({length:4}, (_,i) => ({name:flowCookie+"-"+i,value:"pending"}))
  const response = new NextResponse()
  saveFlow(request(a, old), response, a, "latest", 600)
  assert.equal(response.cookies.get(old[0].name)?.maxAge, 0)
  assert.equal(response.cookies.getAll().length, 2)
})
