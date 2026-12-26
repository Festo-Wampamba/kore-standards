"use client"

import { Suspense } from "react"
import { useTrialAuth } from "@/services/identity/components/TrialSessionProvider"
import { TrialMenu } from "@/services/identity/components/TrialMenu"

import { useUser } from "@clerk/nextjs"
import { SidebarUserButtonClient } from "./_SidebarUserButtonClient"

export function SidebarUserButton() {
  return <Suspense fallback={null}><AccountMenu /></Suspense>
}

function AccountMenu() {
  const { session } = useTrialAuth()
  if (session) return <TrialMenu name={session.name} />
  return <ClerkMenu />
}

function ClerkMenu() {
  const { user } = useUser()
  if (!user) return null
  const email = user.primaryEmailAddress?.emailAddress ?? ""
  return <SidebarUserButtonClient user={{
    name: user.fullName ?? user.username ?? email,
    email,
    imageUrl: user.imageUrl,
  }} />
}
