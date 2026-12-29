import { createHmac, randomUUID } from "node:crypto"

// Called only after checking the confirmed booking. Never serialize the shared key.
export function interviewIceServers(open: boolean, ends: number, env: Record<string, string | undefined> = process.env): RTCIceServer[] {
  const servers: RTCIceServer[] = [{ urls: env.KORE_STUN_URL || "stun:stun.l.google.com:19302" }]
  const secret = env.KORE_TURN_SECRET
  if (!open || !secret || ends <= Date.now()) return servers

  // One malformed URL can make the browser reject the entire peer configuration.
  const urls = (env.KORE_TURN_URL ?? "").split(",").map(url => url.trim()).filter(url => {
    const match = /^turns?:(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::(\d{1,5}))?(?:\?transport=(?:udp|tcp))?$/i.exec(url)
    return match && (!match[1] || (+match[1] > 0 && +match[1] <= 65535))
  })
  if (urls.length) {
    const username = Math.ceil(ends / 1000) + ":" + randomUUID()
    servers.push({ urls, username, credential: createHmac("sha1", secret).update(username).digest("base64") })
  }
  return servers
}
