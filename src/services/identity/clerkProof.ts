import { auth, clerkClient, currentUser } from "@clerk/nextjs/server"
import { getTrialSession } from "./session"

export async function clerkProof() {
  if (await getTrialSession()) return null
  const { userId, sessionId, factorVerificationAge } = await auth()
  if (!userId || !sessionId || !factorVerificationAge) return null
  const [first, second] = factorVerificationAge
  if (first < 0 || first > 5) return null
  const user = await currentUser()
  if (!user || user.id !== userId || user.banned || user.locked ||
      (user.twoFactorEnabled && (second < 0 || second > 5))) return null
  const address = user.primaryEmailAddress
  if (!address || address.verification?.status !== "verified") return null
  return { userId, sessionId, email: address.emailAddress }
}

export async function activeClerkAccount(id: string, email: string) {
  const user = await (await clerkClient()).users.getUser(id)
  const address = user.primaryEmailAddress
  return !user.banned && !user.locked && address?.verification?.status === "verified" &&
    address.emailAddress.toLowerCase() === email.toLowerCase()
}
