import type { ReactNode } from "react"
import { getTrialSession } from "@/services/identity/session"
import { TrialSessionProvider } from "./TrialSessionProvider"

export function IdentityProvider({ children }: { children: ReactNode }) {
  return <TrialSessionProvider session={getTrialSession()}>{children}</TrialSessionProvider>
}
