#!/usr/bin/env node

import { performance } from "node:perf_hooks"
import pg from "pg"

const { Pool } = pg

function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`test-identity-load: ${name} is required`)
  return value
}

function connectionString() {
  const url = new URL("postgres://localhost/")
  url.hostname = required("DB_HOST")
  url.port = process.env.DB_PORT || "5432"
  url.pathname = `/${encodeURIComponent(required("DB_NAME"))}`
  url.username = required("DB_USER")
  url.password = required("DB_PASSWORD")
  return url.toString()
}

const iterations = Number.parseInt(process.env.IDENTITY_LOAD_ITERATIONS || "200", 10)
if (!Number.isInteger(iterations) || iterations < 1 || iterations > 500) {
  throw new Error("test-identity-load: IDENTITY_LOAD_ITERATIONS must be between 1 and 500")
}

const expectedUserId = required("IDENTITY_LOAD_EXPECTED_USER_ID")
const expectedOrgId = required("IDENTITY_LOAD_EXPECTED_ORG_ID")
const expectedRole = required("IDENTITY_LOAD_EXPECTED_ROLE")
const tokenHash = required("IDENTITY_LOAD_TOKEN_HASH")
const pool = new Pool({
  connectionString: connectionString(),
  max: 4,
  connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 5_000,
})

const query = `
  SELECT
    u."id" AS "userId",
    u."name" AS "name",
    s."organizationId" AS "orgId",
    o."name" AS "orgName",
    m."role" AS "role"
  FROM "identity_sessions" s
  INNER JOIN "users" u ON u."id" = s."userId"
  LEFT JOIN "organization_memberships" m
    ON m."userId" = s."userId"
   AND m."organizationId" = s."organizationId"
  LEFT JOIN "organizations" o ON o."id" = s."organizationId"
  WHERE s."tokenHash" = $1
    AND s."expiresAt" > now()
  LIMIT 1
`

const timings = []
try {
  for (let index = 0; index < iterations; index += 1) {
    const started = performance.now()
    const result = await pool.query(query, [tokenHash])
    const row = result.rows[0]
    if (!row || row.userId !== expectedUserId || row.orgId !== expectedOrgId || row.role !== expectedRole) {
      throw new Error(`test-identity-load: session membership mismatch at iteration ${index + 1}`)
    }
    timings.push(performance.now() - started)
  }
} finally {
  await pool.end()
}

timings.sort((left, right) => left - right)
const p95 = timings[Math.min(timings.length - 1, Math.ceil(timings.length * 0.95) - 1)]
const total = timings.reduce((sum, value) => sum + value, 0)
const average = total / timings.length
const maximum = timings[timings.length - 1]

console.log(
  `identity membership load passed: ${iterations} reads, ` +
  `avg=${average.toFixed(2)}ms p95=${p95.toFixed(2)}ms max=${maximum.toFixed(2)}ms`,
)
