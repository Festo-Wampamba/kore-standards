"use client"

import { useTrialAuth } from "@/services/identity/components/TrialSessionProvider"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { SidebarMenuButton, useSidebar } from "@/components/ui/sidebar"
import { SignOutButton } from "@/services/clerk/components/AuthButton"
import { useClerk } from "@clerk/nextjs"
import { BellIcon, ChevronsUpDown, FileTextIcon, LogOutIcon, UserIcon } from "lucide-react"
import Link from "next/link"

type User = {
        name: string
        imageUrl: string
        email: string
    }

export function SidebarUserButtonClient({
    user,
}: {
    user: User
}) {

    const { isMobile, setOpenMobile } = useSidebar()
    const { openUserProfile } = useClerk()

    const { linking } = useTrialAuth()
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <SidebarMenuButton 
                    size="lg" 
                    className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
                >
                    <UserInfo {...user} />
                    <ChevronsUpDown className="ml-auto group-data-[state=collapsed]:hidden" />
                </SidebarMenuButton>
            </DropdownMenuTrigger>
            <DropdownMenuContent
            sideOffset={4}
            align="end"
            side={isMobile ? "bottom" : "right"}
            className="min-w-64 max-w-80">
                <DropdownMenuLabel className="font-normal p-1">
                    <UserInfo {...user} />
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => {
                    openUserProfile()
                    setOpenMobile(false)
                }}>
                    <UserIcon className="mr-1" /> Profile
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                    <Link href="/user-settings/resume" onClick={() => setOpenMobile(false)}>
                        <FileTextIcon className="mr-1" /> Résumé
                    </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                    <Link href="/user-settings/notifications" onClick={() => setOpenMobile(false)}>
                        <BellIcon className="mr-1" /> Notification settings
                    </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {linking && <DropdownMenuItem asChild>
                    <Link href="/auth/trial/security" onClick={() => setOpenMobile(false)}>Account security</Link>
                </DropdownMenuItem>}
                <SignOutButton>
                <DropdownMenuItem>
                    <LogOutIcon className="mr-1" /> Sign Out
                </DropdownMenuItem>
                </SignOutButton>
            </DropdownMenuContent>
        </DropdownMenu>
    )
}

function UserInfo({ imageUrl, email, name }: User) {
    const nameInitials = name
        .split(" ")
        .slice(0, 2)
        .map(str => str[0] ?? "")
        .filter(Boolean)
        .join("")
        .toUpperCase();

    return (
    <div className="flex items-center gap-2 overflow-hidden">
        <Avatar className="rounded-lg size-8">
            <AvatarImage src={imageUrl} alt={name} />
            <AvatarFallback className="uppercase bg-primary text-primary-foreground">{nameInitials}</AvatarFallback>
        </Avatar>
        <div className="flex flex-col flex-1 min-w-0 leading-tight group-data-[state=collapsed]:hidden">
            <span className="truncate text-sm font-semibold">{name}</span>
            <span className="truncate text-xs">{email}</span>
        </div>
    </div>
    )
}
