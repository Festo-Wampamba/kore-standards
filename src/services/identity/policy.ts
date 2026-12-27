// Public OIDC identifiers for the isolated pilot. Never accept an issuer or
// callback origin from a request header, query parameter or provider profile.
export const staging = "https://staging.korestandard.com"
export const issuer = "https://auth-staging.korestandard.com"
export const clientId = "405708329613066243"
export const redirectUri = staging + "/auth/trial/callback"
const pilotSubjects = new Set(["405707351014768643", "405707428642947075"])

export function trialEnabled() {
  return process.env.APP_URL === staging && process.env.KORE_ZITADEL_TRIAL === "true"
}

export function registrationEnabled() {
  return trialEnabled() && process.env.KORE_ZITADEL_REGISTRATION === "true"
}

export function linkingEnabled() {
  return trialEnabled() && process.env.KORE_ZITADEL_LINKING === "true"
}

export function hasSecondFactor(amr: unknown): boolean {
  return Array.isArray(amr) && (amr.includes("mfa") ||
    (amr.includes("pwd") && (amr.includes("otp") || amr.includes("hwk"))))
}

export const sessionCookie = "__Host-kore-trial"
export const flowCookie = "__Host-kore-flow"
export const cookieOptions = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const

export function canProvision(subject: string) {
  return pilotSubjects.has(subject) || registrationEnabled()
}

export function trialProfile(claims: {
  iss: string; sub: string; email?: unknown; email_verified?: unknown; name?: unknown
}, appointed = false) {
  if (claims.iss !== issuer || !claims.sub || (!appointed && !canProvision(claims.sub) && !linkingEnabled()) ||
      claims.email_verified !== true || typeof claims.email !== "string" ||
      !claims.email.trim() || typeof claims.name !== "string" || !claims.name.trim()) return null
  return { issuer, subject: claims.sub, email: claims.email.trim().toLowerCase(), name: claims.name.trim() }
}

const review = ["org:job_listing_applications:change_rating", "org:job_listing_applications:change_stage"]
const manage = ["org:job_listings:create", "org:job_listings:update", "org:job_listings:delete", "org:job_listings:change_status"]

export function trialHas(role: "owner" | "reviewer" | null, check: { permission?: string; feature?: string }) {
  if (!role) return false
  if (check.permission) return review.includes(check.permission) ||
    (role === "owner" && manage.includes(check.permission))
  // The staging trial grants one standard vacancy and no premium features.
  return role === "owner" && check.feature === "post_1_job_listing"
}

// Imported membership permissions are a ceiling until the owner explicitly changes the role.
export function teamPermissions(role: "owner" | "reviewer", imported: string[] | null) {
  const permissions = role === "owner" ? [...review, ...manage] : review
  return permissions.filter(permission => !imported || imported.includes(permission))
}
