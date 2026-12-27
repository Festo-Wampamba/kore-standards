import * as oidc from "openid-client"
import { z } from "zod"
import { clientId, issuer, redirectUri, trialProfile, hasSecondFactor } from "./policy"

const flowSchema = z.object({
  verifier: z.string().min(43).max(128),
  state: z.string().min(32),
  nonce: z.string().min(32),
  expires: z.number(),
  link: z.boolean().default(false),
})

async function configuration() {
  const config = await oidc.discovery(new URL(issuer), clientId, undefined, oidc.None(), { timeout: 10 })
  oidc.enableNonRepudiationChecks(config)
  return config
}

export async function beginLogin(intent: "login" | "link" | "register" | "recover" = "login") {
  const config = await configuration()
  const verifier = oidc.randomPKCECodeVerifier()
  const state = oidc.randomState()
  const nonce = oidc.randomNonce()
  const url = oidc.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri, scope: "openid profile email", response_type: "code",
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    code_challenge_method: "S256", state, nonce,
    prompt: intent === "register" ? "create" : intent === "login" ? "select_account" : "login",
    ...(intent === "link" ? { max_age: "300" } : {}),
  })
  return { url, state, flow: JSON.stringify({ link: intent === "link", verifier, state, nonce, expires: Date.now() + 600_000 }) }
}

export async function finishLogin(search: string, cookie: string) {
  const flow = flowSchema.parse(JSON.parse(cookie))
  const url = new URL(redirectUri)
  url.search = search
  if (flow.expires <= Date.now() || url.searchParams.get("state") !== flow.state ||
    !url.searchParams.get("code") || url.searchParams.has("error")) return null
  const config = await configuration()
  const tokens = await oidc.authorizationCodeGrant(config, url, {
    ...(flow.link ? { maxAge: 300 } : {}),
    pkceCodeVerifier: flow.verifier, expectedNonce: flow.nonce, expectedState: flow.state, idTokenExpected: true,
  })
  const claims = tokens.claims()
  if (!claims) return null
  const info = await oidc.fetchUserInfo(config, tokens.access_token, claims.sub)
  const mfa = hasSecondFactor(claims.amr)
  // Only look up a special appointment when ordinary login policy declines.
  const identity = { ...info, iss: claims.iss, sub: claims.sub }
  let profile = trialProfile(identity)
  if (!profile && mfa && info.email_verified === true && typeof info.email === "string") {
    const { reservedAdmin } = await import("@/features/admin/identity")
    const { userIdFor } = await import("./store")
    profile = trialProfile(identity, await reservedAdmin(userIdFor(claims.iss, claims.sub), info.email))
  }
  return profile && { ...profile, link: flow.link, mfa, state: flow.state }
}
