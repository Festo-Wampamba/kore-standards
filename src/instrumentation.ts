import type { Instrumentation } from "next"
import { report } from "./features/operations/monitor"

export const onRequestError: Instrumentation.onRequestError = () => {
  report("request_error")
}
