"use client";

import { ReactNode, Suspense } from "react";
import { Show } from "@clerk/nextjs";
import { useTrialAuth } from "@/services/identity/components/TrialSessionProvider";

export function SignedOut({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}><SignedOutContent>{children}</SignedOutContent></Suspense>;
}

export function SignedIn({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}><SignedInContent>{children}</SignedInContent></Suspense>;
}

function SignedOutContent({ children }: { children: ReactNode }) {
  const { session } = useTrialAuth();
  if (session != null) return null;
  return <Show when="signed-out">{children}</Show>;
}

function SignedInContent({ children }: { children: ReactNode }) {
  const { session } = useTrialAuth();
  if (session != null) return children;
  return <Show when="signed-in">{children}</Show>;
}
