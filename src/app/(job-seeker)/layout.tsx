import { ReviewNav } from "@/features/recruitment/ReviewNav"
import { Suspense } from "react"
import { AppSidebar } from "@/components/sidebar/AppSidebar";
import { SidebarNavMenuGroup } from "@/components/sidebar/SidebarNavMenuGroup";
import { SidebarUserButton } from "@/features/users/components/SidebarUserButton";
import {
  ClipboardListIcon,
  FilesIcon,
  SearchIcon,
  LayoutDashboardIcon,
  LogInIcon,
} from "lucide-react";
import { ReactNode } from "react";

export default function JobSeekerLayout({
  children,
  sidebar,
}: {
  children: ReactNode;
  sidebar: ReactNode;
}) {
  return (
    <AppSidebar
      content={
        <>
          {sidebar}
          <Suspense><ReviewNav /></Suspense>
          <SidebarNavMenuGroup
            className="mt-auto"
            items={[
              { href: "/", icon: <ClipboardListIcon />, label: "Job Board" },
              { href: "/ai-search", icon: <SearchIcon />, label: "AI job search" },
              { href: "/applications", icon: <FilesIcon />, label: "My applications", authStatus: "signed-in" },
              {
                href: "/employer",
                icon: <LayoutDashboardIcon />,
                label: "Employer Dashboard",
              },
              {
                href: "/sign-in",
                icon: <LogInIcon />,
                label: "Sign In",
                authStatus: "signed-out",
              },
            ]}
          />
        </>
      }
      footerButton={<SidebarUserButton />}
    >
      {children}
    </AppSidebar>
  );
}
