import { employerDestination } from "./_routing"
import { getCurrentOrganization } from "@/services/clerk/lib/getCurrentAuth"
import { redirect } from "next/navigation"
import { Suspense } from "react"

export default function EmployerHomePage() {
  return <Suspense><EmployerDestination /></Suspense>
}

async function EmployerDestination(): Promise<never> {
  const { orgId } = await getCurrentOrganization()
  if (!orgId) redirect("/organization/select")
  redirect(await employerDestination(orgId))
}
