import { cache } from "react"
import { auth as clerkAuth } from "@clerk/nextjs/server"
import { staging } from "./policy"
import { localGrant } from "./grant"

export const getLocalPlan = cache(async () => {
  if (process.env.APP_URL !== staging) return null
  const { orgId } = await clerkAuth()
  return orgId ? localGrant(orgId) : null
})
