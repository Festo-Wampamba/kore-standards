import { createHash } from "node:crypto"
import type { NextRequest, NextResponse } from "next/server"
import { cookieOptions, flowCookie } from "./policy"

const prefix = flowCookie + "-"
const limit = 4

function nameFor(state: string) {
  return prefix + createHash("sha256").update(state).digest("hex").slice(0, 32)
}

function pending(request: NextRequest) {
  return request.cookies.getAll().filter(({name}) => name.startsWith(prefix) || name === flowCookie)
}

function expire(response: NextResponse, name: string) {
  response.cookies.set(name, "", { ...cookieOptions, maxAge: 0 })
}

export function clearFlows(request: NextRequest, response: NextResponse) {
  for (const { name } of pending(request)) expire(response, name)
}

export function saveFlow(request: NextRequest, response: NextResponse, state: string, flow: string, maxAge: number) {
  // Limit header growth when sign-in is abandoned repeatedly.
  const previous = pending(request)
  for (const { name } of previous.slice(0, Math.max(0, previous.length - limit + 1))) expire(response, name)
  response.cookies.set(nameFor(state), flow, { ...cookieOptions, maxAge })
}

export function consumeFlow(request: NextRequest, response: NextResponse) {
  const states = request.nextUrl.searchParams.getAll("state")
  if (states.length !== 1 || !/^[A-Za-z0-9_-]{32,128}$/.test(states[0])) return
  const state = states[0]
  const found = request.cookies.get(nameFor(state))
  if (found) {
    expire(response, found.name)
    return found.value
  }
  // Accept a matching pre-deployment flow until its original expiry.
  const legacy = request.cookies.get(flowCookie)
  if (!legacy) return
  try {
    if (JSON.parse(legacy.value)?.state !== state) return
  } catch { return }
  expire(response, legacy.name)
  return legacy.value
}
