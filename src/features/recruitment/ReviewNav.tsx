import { ClipboardCheckIcon, ShieldCheckIcon } from "lucide-react"
import { SidebarNavMenuGroup } from "@/components/sidebar/SidebarNavMenuGroup"
import { adminIdentity } from "@/features/admin/dashboard"
import { actor } from "./access"

export async function ReviewNav() {
  const [a, admin] = await Promise.all([actor(), adminIdentity()])
  const items = []
  if (a?.verifier || a?.reviewer) items.push({ href: "/review", label: "KORE review desk", icon: <ClipboardCheckIcon /> })
  if (admin) items.push({ href: "/admin", label: "KORE administration", icon: <ShieldCheckIcon /> })
  return items.length ? <SidebarNavMenuGroup items={items} /> : null
}
