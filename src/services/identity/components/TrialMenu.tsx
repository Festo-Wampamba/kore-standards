"use client"

import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar"
import { ArrowLeftRight, Bell, ChartNoAxesColumn, Building2, ShieldCheck, ChevronsUpDown, FileText, LogOut, UserRound } from "lucide-react"
import Link from "next/link"

export function TrialMenu({ name, organization }: { name: string; organization?: string }) {
  const { isMobile, setOpenMobile } = useSidebar()
  const items = organization
    ? [{ href: "/employer/user-settings", label: "Employer settings", icon: Bell },
       { href: "/employer/pricing", label: "Pilot plan and usage", icon: ChartNoAxesColumn }]
    : [{ href: "/user-settings/resume", label: "My résumé", icon: FileText },
       { href: "/user-settings/notifications", label: "Notifications", icon: Bell }]
  const Icon = organization ? Building2 : UserRound
  return <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <SidebarMenuButton size="lg">
        <Icon />
        <span className="grid min-w-0 text-left group-data-[state=collapsed]:hidden">
          <span className="truncate font-medium">{organization ?? name}</span>
          <span className="truncate text-xs text-muted-foreground">{organization ? name : "ZITADEL pilot"}</span>
        </span>
        <ChevronsUpDown className="ml-auto group-data-[state=collapsed]:hidden" />
      </SidebarMenuButton>
    </DropdownMenuTrigger>
    <DropdownMenuContent side={isMobile ? "bottom" : "right"} align="end" className="min-w-56">
      {[...items, { href: "/auth/trial/security", label: "Account security", icon: ShieldCheck }, { href: "/auth/trial/organizations", label: "Switch account or organization", icon: ArrowLeftRight }]
        .map(({ href, label, icon: ItemIcon }) => <DropdownMenuItem key={href} asChild>
          <Link href={href} onClick={() => setOpenMobile(false)}><ItemIcon />{label}</Link>
        </DropdownMenuItem>)}
      <DropdownMenuSeparator />
      <form method="post" action="/auth/trial/logout">
        <DropdownMenuItem asChild onSelect={event => event.preventDefault()}>
          <button type="submit" className="w-full"><LogOut />Sign out</button>
        </DropdownMenuItem>
      </form>
    </DropdownMenuContent>
  </DropdownMenu>
}
