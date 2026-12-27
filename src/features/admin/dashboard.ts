import { auth, getTrialSession } from "@/services/identity/session"
import { appointed } from "./access"
import { readDashboard } from "./data"

export async function adminIdentity() {
  if (await getTrialSession()) return null
  const { userId } = await auth()
  return userId && appointed(userId) ? userId : null
}

export async function getAdminDashboard() {
  const id = await adminIdentity()
  return id ? readDashboard(id) : null
}
