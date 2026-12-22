import { ClipboardCheckIcon } from "lucide-react"
import { SidebarNavMenuGroup } from "@/components/sidebar/SidebarNavMenuGroup"
import { actor } from "./access"

export async function ReviewNav() {
  const a = await actor()
  if (!a?.verifier && !a?.reviewer) return null
  return <SidebarNavMenuGroup items={[{ href: "/review", label: "KORE review desk", icon: <ClipboardCheckIcon /> }]} />
}
