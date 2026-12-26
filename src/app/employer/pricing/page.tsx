import { PricingTable } from "@/services/clerk/components/PricingTable"
import { Suspense } from "react"

export default function PricingPage() {
  return (
    <div className="flex min-h-full items-center justify-center p-4">
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading plan details…</p>}>
        <PricingTable />
      </Suspense>
    </div>
  )
}
