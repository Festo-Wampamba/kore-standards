import { auth, currentUser } from "@clerk/nextjs/server"
import { cookies } from "next/headers"
import { sessionCookie } from "@/services/identity/policy"
import { zitadelAdmin } from "./identity"
import { getTrialSession } from "@/services/identity/session"
import { activeAdmin, appointed } from "./access"
import { enrolledAdmin, hasAdminFactors } from "./mfa"
import { readDashboard } from "./data"

export async function adminIdentity() {
  const trial = await getTrialSession()
  if (trial) {
    const token = (await cookies()).get(sessionCookie)?.value
    return token && await zitadelAdmin(token) === trial.userId ? { userId: trial.userId, token } : null
  }
  const { userId, sessionId, factorVerificationAge } = await auth()
  if (!userId || !sessionId || !appointed(userId) || !hasAdminFactors(factorVerificationAge)) return null
  if (!await activeAdmin(userId)) return null
  try {
    return enrolledAdmin(userId, await currentUser()) ? userId : null
  } catch {
    return null
  }
}

export async function getAdminDashboard() {
  const id = await adminIdentity()
  return id ? readDashboard(id) : null
}
