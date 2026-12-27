import { cache } from "react"
import { auth as clerkAuth } from "@clerk/nextjs/server"
import { staging } from "./policy"
import { localGrant } from "./grant"

export const clerkGrant = cache(async () => {
  if (process.env.APP_URL !== staging) return null
  const { orgId, userId } = await clerkAuth()
  return orgId && userId ? localGrant(orgId, userId) : null
})

export async function getLocalPlan() {
  const grant = await clerkGrant()
  return grant?.denied ? null : grant
}
