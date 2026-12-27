import { auth, currentUser } from "@clerk/nextjs/server"
import { getTrialSession } from "@/services/identity/session"
import { activeAdmin, appointed } from "./access"
import { enrolledAdmin, hasAdminFactors } from "./mfa"
import { readDashboard } from "./data"

export async function adminIdentity() {
  if (await getTrialSession()) return null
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
