import { cache } from "react"
import { auth } from "./session"
import { localGrant } from "./grant"
import { staging } from "./policy"

export const getSubscriptionDetails = cache(async () => {
  if (process.env.APP_URL !== staging) return null
  const { orgId, userId } = await auth()
  if (!orgId || !userId) return null
  const grant = await localGrant(orgId, userId)
  if (!grant || grant.denied) return null
  const admins = (process.env.KORE_SUBSCRIPTION_ADMIN_IDS ?? "").split(",").map(id => id.trim())
  return { ...grant.subscription, role: grant.role, orgId, userId, orgName: grant.orgName,
    canManage: grant.role === "owner" && admins.includes(userId) && grant.subscription.revision > 0 }
})
