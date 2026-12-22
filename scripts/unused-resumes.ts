import { db } from "../src/drizzle/db"
import { unusedResumes } from "../src/features/operations/retention"

async function run() {
  const [mode, ...extra] = process.argv.slice(2)
  if (extra.length || (mode && mode !== "--apply")) throw new Error()
  const apply = mode === "--apply"
  const days = Number(process.env.UNUSED_CV_DAYS)
  const files = await unusedResumes(days, apply)
  console.log(JSON.stringify({ mode:apply ? "removed" : "preview", days, files }))
}
run().catch(() => {
  console.error("Maintenance failed. Check UNUSED_CV_DAYS, database access and options.")
  process.exitCode = 1
}).finally(() => db.$client.end())
