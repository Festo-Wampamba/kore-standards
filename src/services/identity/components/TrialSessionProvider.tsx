"use client"

import { createContext, use, useContext, type ReactNode } from "react"
import type { IdentitySession } from "../store"

type Session = Promise<{ session: IdentitySession | null; linking: boolean }>
const TrialSessionContext = createContext<Session | null>(null)

export function TrialSessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  return <TrialSessionContext.Provider value={session}>{children}</TrialSessionContext.Provider>
}

// Only identity-aware surfaces suspend while the server resolves the session.
export function useTrialAuth() {
  const session = useContext(TrialSessionContext)
  return session ? use(session) : { session: null, linking: false }
}
