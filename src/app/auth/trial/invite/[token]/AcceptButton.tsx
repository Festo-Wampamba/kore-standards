"use client"

import { Button } from "@/components/ui/button"

// Submit the secret only on explicit acceptance. URL fragments stay in the browser.
export function AcceptButton() {
  return <Button type="submit" name="token" onClick={event => {
    event.currentTarget.value = window.location.hash.slice(1)
  }}>Accept invitation</Button>
}
