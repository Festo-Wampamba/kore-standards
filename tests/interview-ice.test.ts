import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { interviewIceServers } from "../src/features/recruitment/ice"

const env = {
  KORE_STUN_URL: "stun:example.org:3478",
  KORE_TURN_URL: "turn:example.org:3478?transport=udp, turns:example.org:5349?transport=tcp",
  KORE_TURN_SECRET: "synthetic-only",
}

test("only an open room with a future end receives temporary relay credentials", () => {
  const end = Date.now() + 60000
  const [, relay] = interviewIceServers(true, end, env)
  assert.deepEqual(relay.urls, env.KORE_TURN_URL.split(", "))
  assert.equal(relay.username?.split(":")[0], String(Math.ceil(end / 1000)))
  assert.notEqual(relay.username, interviewIceServers(true, end, env)[1].username)
  assert.equal(relay.credential, createHmac("sha1", env.KORE_TURN_SECRET).update(relay.username!).digest("base64"))
  assert.equal(interviewIceServers(false, end, env).length, 1)
  assert.equal(interviewIceServers(true, Date.now(), env).length, 1)
  assert.equal(interviewIceServers(true, end, { ...env, KORE_TURN_SECRET: "" }).length, 1)
})

test("invalid relay settings preserve direct calls and single URL compatibility", () => {
  const servers = (KORE_TURN_URL: string) => interviewIceServers(true, Date.now()+5000, {...env, KORE_TURN_URL})
  assert.deepEqual(servers("turn:,turn:bad:65536,https://example.org,turn:user@host"), [{urls:env.KORE_STUN_URL}])
  assert.deepEqual(servers("turn:example.org")[1].urls, ["turn:example.org"])
})
