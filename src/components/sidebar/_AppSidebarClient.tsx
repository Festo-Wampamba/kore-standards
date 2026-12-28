"use client"

import Image from "next/image"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { useIsMobile } from "@/hooks/use-mobile"
import { ReactNode } from "react"

export function AppSidebarClient({ children }: {
    children: ReactNode}) {
        const isMobile = useIsMobile()

        if (isMobile) {
            return <div className="flex flex-col w-full">
                <div className="p-2 border-b flex items-center gap-1">
                    <SidebarTrigger />
                    <span className="inline-flex items-center gap-2 whitespace-nowrap text-base font-semibold"><Image src="/kore.svg" alt="" width={26} height={26} />KORE Standards</span>
                </div>
                <div className="flex-1 flex">{children}</div>
            </div>
        }

        return children
    }