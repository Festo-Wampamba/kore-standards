"use client"

import { useUser } from "@clerk/nextjs"
import { SidebarUserButtonClient } from "./_SidebarUserButtonClient"

export function SidebarUserButton() {
  const { user } = useUser()
  if (!user) return null
  const email = user.primaryEmailAddress?.emailAddress ?? ""
  return <SidebarUserButtonClient user={{
    name: user.fullName ?? user.username ?? email,
    email,
    imageUrl: user.imageUrl,
  }} />
}
