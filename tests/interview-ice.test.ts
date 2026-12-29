import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import test from "node:test"
import { interviewIceServers } from "../src/features/recruitment/ice"
import { waitForIceGatheringComplete } from "../src/features/recruitment/gatherIce"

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

test("ICE restart waits for candidates on the new description despite a stale complete state", async () => {
  const peer = Object.assign(new EventTarget(), {
    iceGatheringState: "complete",
    localDescription: { sdp: "v=0\r\na=ice-ufrag:fresh\r\n" },
  })
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window")
  Object.defineProperty(globalThis, "window", { value: globalThis, configurable: true })
  try {
    let signalled = false
    const waiting = waitForIceGatheringComplete(peer as unknown as RTCPeerConnection)
      .then(() => { signalled = true })
    peer.dispatchEvent(new Event("icegatheringstatechange"))
    await Promise.resolve()
    assert.equal(signalled, false)
    peer.iceGatheringState = "gathering"
    peer.localDescription.sdp += "a=candidate:1 1 UDP 1 192.0.2.1 32001 typ relay\r\n"
    peer.dispatchEvent(new Event("icegatheringstatechange"))
    await Promise.resolve()
    assert.equal(signalled, false)
    peer.iceGatheringState = "complete"
    peer.dispatchEvent(new Event("icegatheringstatechange"))
    await waiting
    assert.equal(signalled, true)
  } finally {
    if (previous) Object.defineProperty(globalThis, "window", previous)
    else Reflect.deleteProperty(globalThis, "window")
  }
})
