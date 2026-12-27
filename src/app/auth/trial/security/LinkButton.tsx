import { Button } from "@/components/ui/button"

export function LinkButton({ linked }: { linked: boolean }) {
  // Let the browser follow the server's OIDC redirect without waiting on a Clerk modal.
  return <Button type="submit" name="action" value={linked ? "unlink" : "link"}>
    {linked ? "Disconnect ZITADEL" : "Verify and link ZITADEL"}
  </Button>
}
