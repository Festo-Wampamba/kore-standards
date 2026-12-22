import { Pool } from "pg"
import { env } from "@/data/env/server"
import { health, report } from "@/features/operations/monitor"

// A bounded probe cannot leave an unbounded queue when PostgreSQL is down.
const probe = new Pool({
  connectionString: env.DATABASE_URL, max: 1, connectionTimeoutMillis: 1500,
  statement_timeout: 1500, query_timeout: 2000, idleTimeoutMillis: 10000,
})
probe.on("error", () => report("database_unavailable"))
let pending: Promise<unknown> | undefined

export async function GET(request: Request) {
  const check = new URL(request.url).pathname.split("/").pop() ?? ""
  return health(check, () => pending ??= probe.query(
    'SELECT id FROM job_listings LIMIT 0; SELECT version FROM interview_attempts LIMIT 0; SELECT version FROM hiring_events LIMIT 0'
  ).finally(() => { pending = undefined }))
}
