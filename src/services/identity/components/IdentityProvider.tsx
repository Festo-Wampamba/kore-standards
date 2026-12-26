import { linkingEnabled } from "../policy"
import type { ReactNode } from "react"
import { getTrialSession } from "@/services/identity/session"
import { TrialSessionProvider } from "./TrialSessionProvider"

export function IdentityProvider({ children }: { children: ReactNode }) {
  return <TrialSessionProvider session={getTrialSession().then(session => ({ session, linking: linkingEnabled() }))}>{children}</TrialSessionProvider>
}
