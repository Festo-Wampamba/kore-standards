"use client"

import { Suspense } from "react"
import { useTrialAuth } from "@/services/identity/components/TrialSessionProvider"
import { TrialMenu } from "@/services/identity/components/TrialMenu"

import { useOrganization, useUser } from "@clerk/nextjs"
import Link from "next/link"
import { SidebarMenuButton } from "@/components/ui/sidebar"
import { SidebarOrganizationButtonClient } from "./_SidebarOrganizationButtonClient"

export function SidebarOrganizationButton() {
  return <Suspense fallback={null}><AccountMenu /></Suspense>
}

function AccountMenu() {
  const { session } = useTrialAuth()
  if (session) return <TrialMenu name={session.name} organization={session.orgName ?? "Select organization"} />
  return <ClerkMenu />
}

function ClerkMenu() {
  const { organization, isLoaded } = useOrganization()
  const { user } = useUser()
  if (!isLoaded) return <SidebarMenuButton disabled>Loading organization…</SidebarMenuButton>
  if (!organization) return <SidebarMenuButton asChild>
    <Link href="/organization/select">Select organization</Link>
  </SidebarMenuButton>
  return <SidebarOrganizationButtonClient
    user={{ email: user?.primaryEmailAddress?.emailAddress ?? "" }}
    organization={{ name: organization.name, imageUrl: organization.imageUrl }}
  />
}
