"use client"

import { useReverification } from "@clerk/nextjs"
import { useState } from "react"
import { Button } from "@/components/ui/button"

export function LinkButton({ linked }: { linked: boolean }) {
  const [pending, setPending] = useState(false)
  const [failed, setFailed] = useState(false)
  const verify = useReverification(() => fetch("/auth/trial/link", {
    method: "POST", body: new URLSearchParams({ action: "check" }), redirect: "error",
  }).then(response => response.json() as Promise<{ ready?: boolean }>))

  return <>
    <input type="hidden" name="action" value={linked ? "unlink" : "link"} />
    <Button type="submit" disabled={pending} onClick={async event => {
      event.preventDefault()
      const form = event.currentTarget.form
      if (!form || pending) return
      setFailed(false)
      setPending(true)
      try {
        const result = await verify()
        if (result?.ready !== true) throw new Error("Verification incomplete")
        form.requestSubmit()
      } catch {
        setFailed(true)
        setPending(false)
      }
    }}>
      {pending ? "Checking your Clerk sign-in…" : linked ? "Disconnect ZITADEL" : "Verify and link ZITADEL"}
    </Button>
    {failed && <p role="alert">Clerk verification did not finish. Try again, or sign out of Clerk and sign back in with your verified account.</p>}
  </>
}
