import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getTrialSession } from "@/services/identity/session"
import { PricingTable as ClerkPricingTable } from "@clerk/nextjs"

export async function PricingTable() {
  const trial = await getTrialSession()
  if (trial) return <TrialPricingTable organizationName={trial.orgName} />

  return (
    <ClerkPricingTable
      for="organization"
      newSubscriptionRedirectUrl="/employer/pricing"
    />
  )
}

function TrialPricingTable({ organizationName }: { organizationName: string | null }) {
  return (
    <Card className="w-full max-w-xl">
      <CardHeader>
        <CardTitle>Uganda pilot plan</CardTitle>
        <CardDescription>
          {organizationName ?? "Your account"} is using KORE during the staging pilot.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="rounded-md border border-primary/30 bg-primary/10 p-3">
          Billing is not enabled for the pilot. There are no charges and no
          payment details to manage here.
        </p>
        <p className="text-muted-foreground">
          Pilot organizations can publish one vacancy at a time. Every vacancy still goes
          through KORE review before it appears on the Uganda job board.
        </p>
      </CardContent>
    </Card>
  )
}
