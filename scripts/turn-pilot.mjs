// Run outside the VPS. SSH issues short-lived credentials only, never forwards media.
import { execFileSync } from "node:child_process"
import { createRequire } from "node:module"
import { readFileSync } from "node:fs"
import ts from "typescript"
const { chromium } = createRequire(import.meta.url)("playwright")
const urls = {
  udp: "turn:turn-staging.korestandard.com:3478?transport=udp",
  tcp: "turn:turn-staging.korestandard.com:3478?transport=tcp",
  tls: "turns:turn-staging.korestandard.com:5349?transport=tcp",
}

function temporaryCredentials() {
  if (process.argv.includes("--web")) {
    const input = `
      import { createRequire } from "node:module"
      const { interviewIceServers } = createRequire(import.meta.url)("./src/features/recruitment/ice.ts")
      const issue = () => {
        const relay = interviewIceServers(true, Date.now() + 180000)[1]
        if (!relay || !Object.values(${JSON.stringify(urls)}).every(url => relay.urls.includes(url))) {
          throw Error("Staging web TURN configuration is incomplete")
        }
        return {username: relay.username, credential: relay.credential}
      }
      console.log(JSON.stringify([issue(), issue(), issue()]))
    `
    return JSON.parse(execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "LogLevel=ERROR",
      "lupora-tunnel", "docker exec -i kore-standards-staging-hjndr6-web-1 node --import tsx --input-type=module -"],
    { input, timeout: 30000 }))
  }
  const input = `
import base64, hmac, json, time, uuid
with open("web.env") as f:
    key = next(line.strip().split("=",1)[1] for line in f if line.startswith("KORE_TURN_SECRET="))
def issue():
    username = str(int(time.time()) + 180) + ":" + str(uuid.uuid4())
    password = base64.b64encode(hmac.digest(key.encode(), username.encode(), "sha1")).decode()
    return dict(username=username, credential=password)
print(json.dumps([issue(), issue(), issue()]))
`
  return JSON.parse(execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "LogLevel=ERROR",
    "lupora-tunnel", "cd ~/kore-turn-staging && python3 -"], { input, timeout: 20000 }))
}

async function call({ transport, url, credentials, both, audioOnly = false, restart = false }) {
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: !audioOnly })
  const peers = [0, 1].map(i => new RTCPeerConnection(url && (i === 0 || both)
    ? { iceTransportPolicy: "relay", iceServers: [{ urls: url, ...credentials[i] }] }
    : { iceServers: url ? [{ urls: "stun:turn-staging.korestandard.com:3478" }] : [] }))
  const errors = new Set()
  const [a,b] = peers
  try {
    for (const peer of peers) {
      peer.onicecandidateerror = event => errors.add(event.errorCode)
      for (const track of stream.getTracks()) peer.addTrack(track, stream)
    }
    async function signal(from, to) {
      await from.setLocalDescription()
      await window.waitForIceGatheringComplete(from)
      if (from.getConfiguration().iceTransportPolicy === "relay" &&
          !from.localDescription.sdp.includes(" typ relay ")) return false
      await to.setRemoteDescription(from.localDescription)
      return true
    }
    if (!await signal(a,b) || !await signal(b,a)) return { failure: "no relay allocation", codes: [...errors] }
    async function measure(peer) {
      const stats = await peer.getStats()
      const reports = [...stats.values()]
      const pair = stats.get(reports.find(r => r.type === "transport")?.selectedCandidatePairId)
      const local = stats.get(pair?.localCandidateId)
      const incoming = kind => reports.find(r => r.type === "inbound-rtp" && r.kind === kind)
      return { type: local?.candidateType, via: local?.relayProtocol,
        audio: incoming("audio")?.packetsReceived ?? 0, video: incoming("video")?.framesDecoded ?? 0 }
    }
    let restarted = false
    let prev
    for (let i = 0; i < 32; i++) {
      await delay(500)
      const current = await Promise.all(peers.map(measure))
      if (prev && current.every((r, n) => r.audio > prev[n].audio &&
          (audioOnly ? r.video === 0 : r.video > prev[n].video) &&
          (url && (n === 0 || both) ? r.type === "relay" && r.via === transport : r.type && r.type !== "relay"))) {
        if (restart && !restarted) {
          const ufrag = peer => peer.localDescription.sdp.match(/^a=ice-ufrag:(.+)$/m)?.[1]
          const original = peers.map(ufrag)
          a.restartIce()
          if (!await signal(a,b)) return { failure: "restart offer missing relay", codes: [...errors] }
          if (!await signal(b,a)) return { failure: "restart answer missing relay", codes: [...errors] }
          if (peers.some((p, n) => !ufrag(p) || ufrag(p) === original[n])) {
            return { failure: "ICE restart did not negotiate fresh credentials", codes: [...errors] }
          }
          restarted = true
          prev = undefined
          continue
        }
        if (peers.every(p => p.iceConnectionState === "connected" || p.iceConnectionState === "completed")) {
          return { selected: current.map(r => r.via || r.type), bidirectionalMedia: true }
        }
      }
      prev = current
    }
    return { failure: "no verified two-way media", codes: [...errors] }
  } finally {
    peers.forEach(p => p.close())
    stream.getTracks().forEach(t => t.stop())
  }
}

const browser = await chromium.launch({ channel: "chrome", args: [
  "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream",
] })
try {
  const page = await browser.newPage()
  await page.route("http://localhost:39488/", route => route.fulfill({ contentType: "text/html", body: "<body></body>" }))
  await page.goto("http://localhost:39488/")
  // Exercise the same non-trickle gathering logic used by the interview room.
  const helper = readFileSync(new URL("../src/features/recruitment/gatherIce.ts", import.meta.url), "utf8")
  const { outputText } = ts.transpileModule(helper, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020,
  } })
  await page.addScriptTag({ content: `((exports) => { ${outputText} })(window)` })
  const run = async (label, props) => {
    const result = await page.evaluate(call, props)
    console.log(label, result)
    if (result.failure) process.exitCode = 1
    return result
  }
  await run("direct control", {})
  for (const [transport, url] of Object.entries(urls)) {
    const credentials = temporaryCredentials()
    const result = await run(transport + " both relayed", { transport, url, credentials, both: true })
    // A relay-to-relay hairpin on one server alone cannot verify its public UDP range.
    if (result.failure !== "no relay allocation") {
      await run(transport + " external peer", { transport, url, credentials: credentials.slice(2), both: false })
    }
  }
  await run("TLS audio only with ICE restart", {
    transport: "tls", url: urls.tls, credentials: temporaryCredentials(), both: true,
    audioOnly: true, restart: true,
  })
} finally {
  await browser.close()
}
