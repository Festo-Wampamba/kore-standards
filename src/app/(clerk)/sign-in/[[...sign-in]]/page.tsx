import { LoadingSpinner } from "@/components/LoadingSpinner"
import { SignIn } from "@clerk/nextjs"
import { Suspense } from "react"

export default function Page() {
  return <Suspense fallback={<LoadingSpinner />}><SignIn /></Suspense>
}
