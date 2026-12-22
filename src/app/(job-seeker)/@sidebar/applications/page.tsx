import { SidebarNavMenuGroup } from "@/components/sidebar/SidebarNavMenuGroup"
import { BellIcon, FileTextIcon } from "lucide-react"

export default function ApplicationsSidebar() {
  return <SidebarNavMenuGroup items={[
    { href: "/user-settings/resume", icon: <FileTextIcon />, label: "My résumé" },
    { href: "/user-settings/notifications", icon: <BellIcon />, label: "Notifications" },
  ]} />
}
