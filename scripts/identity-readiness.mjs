#!/usr/bin/env node

/**
 * Read-only identity migration readiness audit.
 *
 * This script is intentionally an audit, not a migration. It only executes
 * aggregate SELECTs inside a PostgreSQL READ ONLY transaction. It is suitable
 * for the isolated staging database and never prints user, organization,
 * subject, token, email, or resume identifiers.
 */

import pg from "pg"

const { Pool } = pg

export const STAGING_APP_URL = "https://staging.korestandard.com"
export const NATIVE_ID_PREFIX = "zitadel_"

export const REQUIRED_TABLES = Object.freeze([
  "users",
  "organizations",
  "organization_memberships",
  "identity_links",
  "identity_link_requests",
  "identity_sessions",
  "organization_invitations",
  "job_listing_applications",
  "user_resumes",
  "resume_files",
])

const PRODUCTION_NAME = /(?:^|[_-])(prod|production|live)(?:$|[_-])/i
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"])

/**
 * Reject accidental production targets. Staging Compose supplies APP_URL;
 * direct operators may set IDENTITY_READINESS_STAGING=true explicitly when
 * running from a trusted workstation without the web container environment.
 */
export function assertSafeTarget(environment = process.env) {
  const dbName = String(environment.DB_NAME ?? "").trim()
  if (!dbName) throw new Error("identity-readiness: DB_NAME is required")

  const appUrl = String(environment.APP_URL ?? "").trim().replace(/\/+$/, "")
  if (environment.NODE_ENV === "production" && appUrl !== STAGING_APP_URL) {
    throw new Error("identity-readiness: expected the exact staging origin")
  }
  if (appUrl && appUrl !== STAGING_APP_URL) {
    throw new Error(`identity-readiness: APP_URL must be ${STAGING_APP_URL}`)
  }

  if (PRODUCTION_NAME.test(dbName)) {
    throw new Error("identity-readiness: refusing a production-looking database name")
  }

  const host = String(environment.DB_HOST ?? "").trim().toLowerCase()
  const explicitStaging = String(environment.IDENTITY_READINESS_STAGING ?? "").toLowerCase() === "true"
  if (!LOCAL_HOSTS.has(host) && appUrl !== STAGING_APP_URL && !explicitStaging) {
    throw new Error(
      "identity-readiness: remote targets require APP_URL=https://staging.korestandard.com " +
      "or IDENTITY_READINESS_STAGING=true",
    )
  }

  // The Dokploy database is named `kore`; require an explicit staging signal
  // when someone invokes the script outside the web container.
  if (dbName.toLowerCase() === "kore" && appUrl !== STAGING_APP_URL && !explicitStaging) {
    throw new Error("identity-readiness: ambiguous `kore` target; confirm staging explicitly")
  }
}

function required(environment, name) {
  const value = String(environment[name] ?? "").trim()
  if (!value) throw new Error(`identity-readiness: ${name} is required`)
  return value
}

export function connectionString(environment = process.env) {
  const url = new URL("postgres://localhost/")
  url.hostname = required(environment, "DB_HOST")

  const port = String(environment.DB_PORT ?? "5432").trim()
  if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
    throw new Error("identity-readiness: DB_PORT must be between 1 and 65535")
  }
  url.port = port
  url.pathname = `/${encodeURIComponent(required(environment, "DB_NAME"))}`
  url.username = required(environment, "DB_USER")
  url.password = required(environment, "DB_PASSWORD")
  return url.toString()
}

export const TABLE_PRESENCE_QUERY = `
  SELECT table_name
  FROM information_schema.tables
  WHERE table_schema = 'public'
    AND table_name = ANY($1::text[])
`

// The query deliberately returns one row of counts. No identity-bearing
// column is selected into the result and no query below can mutate data.
export const AGGREGATE_QUERY = `
  WITH
  user_metrics AS (
    SELECT
      COUNT(*)::int AS user_total,
      COUNT(*) FILTER (WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}')::int AS user_native,
      COUNT(*) FILTER (WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS user_clerk,
      COUNT(*) FILTER (WHERE l."userId" IS NOT NULL)::int AS user_linked,
      COUNT(*) FILTER (
        WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}' AND l."userId" IS NULL
      )::int AS user_clerk_unlinked,
      COUNT(*) FILTER (
        WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}' AND l."userId" IS NOT NULL
      )::int AS user_native_linked
    FROM "users" u
    LEFT JOIN "identity_links" l ON l."userId" = u."id"
  ),
  organization_metrics AS (
    SELECT
      COUNT(*)::int AS organization_total,
      COUNT(*) FILTER (WHERE left(o."id", 8) = '${NATIVE_ID_PREFIX}')::int AS organization_native,
      COUNT(*) FILTER (WHERE left(o."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS organization_clerk,
      COUNT(*) FILTER (
        WHERE left(o."id", 8) = '${NATIVE_ID_PREFIX}'
          AND NOT EXISTS (
            SELECT 1
            FROM "organization_memberships" owner_membership
            WHERE owner_membership."organizationId" = o."id"
              AND owner_membership."role" = 'owner'
          )
      )::int AS organization_native_without_owner
    FROM "organizations" o
  ),
  link_metrics AS (
    SELECT
      COUNT(*)::int AS link_total,
      COUNT(*) FILTER (WHERE left(l."subjectKey", 8) <> '${NATIVE_ID_PREFIX}')::int AS link_invalid_subject,
      COUNT(*) FILTER (WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}')::int AS link_to_native_user,
      COUNT(*) FILTER (WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS link_to_clerk_user
    FROM "identity_links" l
    LEFT JOIN "users" u ON u."id" = l."userId"
  ),
  pending_metrics AS (
    SELECT
      COUNT(*)::int AS pending_total,
      COUNT(*) FILTER (WHERE p."expiresAt" > now())::int AS pending_active,
      COUNT(*) FILTER (WHERE p."expiresAt" <= now())::int AS pending_expired,
      COUNT(*) FILTER (
        WHERE p."expiresAt" > now() AND left(u."id", 8) = '${NATIVE_ID_PREFIX}'
      )::int AS pending_native_user,
      COUNT(*) FILTER (
        WHERE p."expiresAt" > now() AND left(u."id", 8) <> '${NATIVE_ID_PREFIX}'
      )::int AS pending_clerk_user
    FROM "identity_link_requests" p
    LEFT JOIN "users" u ON u."id" = p."userId"
  ),
  invitation_metrics AS (
    SELECT
      COUNT(*)::int AS invitation_total,
      COUNT(*) FILTER (WHERE i."expiresAt" > now())::int AS invitation_active,
      COUNT(*) FILTER (WHERE i."expiresAt" <= now())::int AS invitation_expired
    FROM "organization_invitations" i
  ),
  session_metrics AS (
    SELECT
      COUNT(*) FILTER (WHERE s."expiresAt" > now())::int AS session_active,
      COUNT(*) FILTER (WHERE s."expiresAt" <= now())::int AS session_expired,
      COUNT(*) FILTER (
        WHERE s."expiresAt" > now() AND left(u."id", 8) = '${NATIVE_ID_PREFIX}'
      )::int AS session_active_native,
      COUNT(*) FILTER (
        WHERE s."expiresAt" > now() AND left(u."id", 8) <> '${NATIVE_ID_PREFIX}'
      )::int AS session_active_clerk
    FROM "identity_sessions" s
    LEFT JOIN "users" u ON u."id" = s."userId"
  ),
  membership_metrics AS (
    SELECT
      COUNT(*)::int AS membership_total,
      COUNT(*) FILTER (WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}')::int AS membership_native_users,
      COUNT(*) FILTER (WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS membership_clerk_users,
      COUNT(*) FILTER (WHERE left(o."id", 8) = '${NATIVE_ID_PREFIX}')::int AS membership_native_organizations,
      COUNT(*) FILTER (WHERE left(o."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS membership_clerk_organizations,
      COUNT(*) FILTER (
        WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}'
          AND left(o."id", 8) = '${NATIVE_ID_PREFIX}'
      )::int AS membership_native_to_native,
      COUNT(*) FILTER (
        WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}'
          AND left(o."id", 8) <> '${NATIVE_ID_PREFIX}'
      )::int AS membership_clerk_to_clerk,
      COUNT(*) FILTER (
        WHERE (left(u."id", 8) = '${NATIVE_ID_PREFIX}')
          <> (left(o."id", 8) = '${NATIVE_ID_PREFIX}')
      )::int AS membership_mixed_provider,
      COUNT(*) FILTER (WHERE u."id" IS NULL OR o."id" IS NULL)::int AS membership_orphaned
    FROM "organization_memberships" m
    LEFT JOIN "users" u ON u."id" = m."userId"
    LEFT JOIN "organizations" o ON o."id" = m."organizationId"
  ),
  application_metrics AS (
    SELECT
      COUNT(*)::int AS application_total,
      COUNT(*) FILTER (WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}')::int AS application_native_users,
      COUNT(*) FILTER (WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS application_clerk_users,
      COUNT(*) FILTER (WHERE a."resumeFileKey" IS NOT NULL)::int AS application_with_resume,
      COUNT(*) FILTER (WHERE a."resumeFileKey" IS NULL)::int AS application_without_resume,
      COUNT(*) FILTER (
        WHERE a."resumeFileKey" IS NOT NULL AND rf."key" IS NULL
      )::int AS application_missing_resume_file,
      COUNT(*) FILTER (
        WHERE a."resumeFileKey" IS NOT NULL
          AND rf."key" IS NOT NULL
          AND rf."userId" <> a."userId"
      )::int AS application_resume_owner_mismatch,
      COUNT(*) FILTER (WHERE u."id" IS NULL)::int AS application_orphaned_user
    FROM "job_listing_applications" a
    LEFT JOIN "users" u ON u."id" = a."userId"
    LEFT JOIN "resume_files" rf ON rf."key" = a."resumeFileKey"
  ),
  resume_metrics AS (
    SELECT
      COUNT(*)::int AS current_resume_total,
      COUNT(*) FILTER (WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}')::int AS current_resume_native_users,
      COUNT(*) FILTER (WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS current_resume_clerk_users,
      COUNT(*) FILTER (
        WHERE r."resumeFileKey" IS NOT NULL AND rf."key" IS NOT NULL
      )::int AS current_resume_with_file,
      COUNT(*) FILTER (
        WHERE r."resumeFileKey" IS NULL OR rf."key" IS NULL
      )::int AS current_resume_missing_file,
      COUNT(*) FILTER (
        WHERE r."resumeFileKey" IS NOT NULL
          AND rf."key" IS NOT NULL
          AND rf."userId" <> r."userId"
      )::int AS current_resume_owner_mismatch,
      COUNT(*) FILTER (WHERE u."id" IS NULL)::int AS current_resume_orphaned_user
    FROM "user_resumes" r
    LEFT JOIN "users" u ON u."id" = r."userId"
    LEFT JOIN "resume_files" rf ON rf."key" = r."resumeFileKey"
  ),
  resume_file_metrics AS (
    SELECT
      COUNT(*)::int AS resume_file_total,
      COUNT(*) FILTER (WHERE left(u."id", 8) = '${NATIVE_ID_PREFIX}')::int AS resume_file_native_users,
      COUNT(*) FILTER (WHERE left(u."id", 8) <> '${NATIVE_ID_PREFIX}')::int AS resume_file_clerk_users,
      COUNT(*) FILTER (WHERE u."id" IS NULL)::int AS resume_file_orphaned
    FROM "resume_files" rf
    LEFT JOIN "users" u ON u."id" = rf."userId"
  ),
  user_resume_coverage AS (
    SELECT
      COUNT(*) FILTER (WHERE r."userId" IS NOT NULL)::int AS user_with_current_resume,
      COUNT(*) FILTER (WHERE r."userId" IS NULL)::int AS user_without_current_resume,
      COUNT(*) FILTER (
        WHERE r."userId" IS NOT NULL AND left(u."id", 8) = '${NATIVE_ID_PREFIX}'
      )::int AS user_native_with_current_resume,
      COUNT(*) FILTER (
        WHERE r."userId" IS NOT NULL AND left(u."id", 8) <> '${NATIVE_ID_PREFIX}'
      )::int AS user_clerk_with_current_resume
    FROM "users" u
    LEFT JOIN "user_resumes" r ON r."userId" = u."id"
  ),
  duplicate_email_metrics AS (
    SELECT
      COALESCE(SUM(email_count - 1), 0)::int AS duplicate_email_rows,
      COUNT(*)::int AS duplicate_email_groups
    FROM (
      SELECT lower(trim("email")) AS normalized_email, COUNT(*)::int AS email_count
      FROM "users"
      GROUP BY lower(trim("email"))
      HAVING COUNT(*) > 1
    ) duplicates
  )
  SELECT
    u.*,
    o.*,
    l.*,
    p.*,
    i.*,
    s.*,
    m.*,
    a.*,
    r.*,
    rf.*,
    ur.*,
    d.*
  FROM user_metrics u
  CROSS JOIN organization_metrics o
  CROSS JOIN link_metrics l
  CROSS JOIN pending_metrics p
  CROSS JOIN invitation_metrics i
  CROSS JOIN session_metrics s
  CROSS JOIN membership_metrics m
  CROSS JOIN application_metrics a
  CROSS JOIN resume_metrics r
  CROSS JOIN resume_file_metrics rf
  CROSS JOIN user_resume_coverage ur
  CROSS JOIN duplicate_email_metrics d
`

function count(value) {
  const number = typeof value === "number" ? value : Number(value ?? 0)
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new Error(`identity-readiness: invalid aggregate count ${String(value)}`)
  }
  return number
}

function coveragePercent(withResume, total) {
  if (total === 0) return null
  return Math.round((withResume / total) * 10000) / 100
}

function blocker(code, value) {
  const amount = count(value)
  return amount > 0 ? { code, count: amount } : null
}

/**
 * Turn the single aggregate SQL row into a stable, identifier-free report.
 * `missingTableCount` is a count rather than a list so the output remains
 * aggregate-only even when an older staging schema is being checked.
 */
export function buildReadinessReport(row = {}, { missingTableCount = 0 } = {}) {
  const metrics = Object.fromEntries(
    Object.entries(row ?? {}).map(([key, value]) => [key, count(value)]),
  )
  const value = key => metrics[key] ?? 0

  const users = {
    total: value("user_total"),
    clerk: value("user_clerk"),
    native: value("user_native"),
    linked: value("user_linked"),
    clerkUnlinked: value("user_clerk_unlinked"),
    nativeLinked: value("user_native_linked"),
  }

  const organizations = {
    total: value("organization_total"),
    clerk: value("organization_clerk"),
    native: value("organization_native"),
    nativeWithoutOwner: value("organization_native_without_owner"),
  }

  const identity = {
    linked: value("link_total"),
    linkedClerkUsers: value("link_to_clerk_user"),
    linkedNativeUsers: value("link_to_native_user"),
    invalidSubjectKeys: value("link_invalid_subject"),
    pending: value("pending_active"),
    pendingTotal: value("pending_total"),
    pendingExpired: value("pending_expired"),
    pendingClerkUsers: value("pending_clerk_user"),
    pendingNativeUsers: value("pending_native_user"),
    activeSessions: value("session_active"),
    expiredSessions: value("session_expired"),
    activeNativeSessions: value("session_active_native"),
    activeClerkSessions: value("session_active_clerk"),
  }

  const invitations = {
    total: value("invitation_total"),
    pending: value("invitation_active"),
    expired: value("invitation_expired"),
  }

  const memberships = {
    total: value("membership_total"),
    clerkUsers: value("membership_clerk_users"),
    nativeUsers: value("membership_native_users"),
    clerkOrganizations: value("membership_clerk_organizations"),
    nativeOrganizations: value("membership_native_organizations"),
    nativeToNative: value("membership_native_to_native"),
    clerkToClerk: value("membership_clerk_to_clerk"),
    mixedProvider: value("membership_mixed_provider"),
    orphaned: value("membership_orphaned"),
  }

  const applications = {
    total: value("application_total"),
    clerkUsers: value("application_clerk_users"),
    nativeUsers: value("application_native_users"),
    withResume: value("application_with_resume"),
    withoutResume: value("application_without_resume"),
    resumeCoveragePercent: coveragePercent(value("application_with_resume"), value("application_total")),
    missingResumeFile: value("application_missing_resume_file"),
    resumeOwnerMismatch: value("application_resume_owner_mismatch"),
    orphanedUser: value("application_orphaned_user"),
  }

  const resumes = {
    currentRows: value("current_resume_total"),
    currentClerkUsers: value("current_resume_clerk_users"),
    currentNativeUsers: value("current_resume_native_users"),
    currentWithFile: value("current_resume_with_file"),
    currentMissingFile: value("current_resume_missing_file"),
    currentOwnerMismatch: value("current_resume_owner_mismatch"),
    currentOrphanedUser: value("current_resume_orphaned_user"),
    files: value("resume_file_total"),
    filesClerkUsers: value("resume_file_clerk_users"),
    filesNativeUsers: value("resume_file_native_users"),
    filesOrphaned: value("resume_file_orphaned"),
    usersWithCurrentResume: value("user_with_current_resume"),
    usersWithoutCurrentResume: value("user_without_current_resume"),
    nativeUsersWithCurrentResume: value("user_native_with_current_resume"),
    clerkUsersWithCurrentResume: value("user_clerk_with_current_resume"),
  }

  const blockers = [
    blocker("missing_required_tables", missingTableCount),
    blocker("unlinked_clerk_users", users.clerkUnlinked),
    blocker("clerk_organizations", organizations.clerk),
    blocker("identity_links_to_native_users", identity.linkedNativeUsers),
    blocker("invalid_identity_link_subjects", identity.invalidSubjectKeys),
    blocker("pending_identity_links", identity.pending),
    blocker("expired_identity_link_requests", identity.pendingExpired),
    blocker("pending_organization_invitations", invitations.pending),
    blocker("expired_organization_invitations", invitations.expired),
    blocker("mixed_provider_memberships", memberships.mixedProvider),
    blocker("orphaned_memberships", memberships.orphaned),
    blocker("native_organizations_without_owner", organizations.nativeWithoutOwner),
    blocker("applications_without_resume", applications.withoutResume),
    blocker("applications_missing_resume_file", applications.missingResumeFile),
    blocker("applications_resume_owner_mismatch", applications.resumeOwnerMismatch),
    blocker("applications_with_orphaned_user", applications.orphanedUser),
    blocker("current_resumes_missing_file", resumes.currentMissingFile),
    blocker("current_resumes_owner_mismatch", resumes.currentOwnerMismatch),
    blocker("current_resumes_with_orphaned_user", resumes.currentOrphanedUser),
    blocker("orphaned_resume_files", resumes.filesOrphaned),
    blocker("duplicate_case_insensitive_emails", value("duplicate_email_rows")),
  ].filter(Boolean)

  return {
    audit: {
      readOnly: true,
      mutatesDatabase: false,
      automaticMigration: false,
    },
    users,
    organizations,
    identity,
    invitations,
    memberships,
    applications,
    resumes,
    duplicateEmails: {
      rows: value("duplicate_email_rows"),
      groups: value("duplicate_email_groups"),
    },
    blockers,
    ready: blockers.length === 0,
  }
}

// Call inside the caller's read-only, repeatable-read transaction.
export async function auditSnapshot(client) {
  const presence = await client.query(TABLE_PRESENCE_QUERY, [REQUIRED_TABLES])
  const present = new Set(presence.rows.map(row => row.table_name))
  const missingTableCount = REQUIRED_TABLES.filter(table => !present.has(table)).length
  if (missingTableCount) return buildReadinessReport({}, { missingTableCount })
  const result = await client.query(AGGREGATE_QUERY)
  return buildReadinessReport(result.rows[0])
}

async function runReadOnlyAudit(pool) {
  const client = await pool.connect()
  try {
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
    await client.query("SET LOCAL statement_timeout = '10s'")
    await client.query("SET LOCAL lock_timeout = '1s'")

    const result = await auditSnapshot(client)
    await client.query("ROLLBACK")
    return result
  } catch (error) {
    try {
      await client.query("ROLLBACK")
    } catch {
      // Preserve the original database error.
    }
    throw error
  } finally {
    client.release()
  }
}

export async function audit(environment = process.env) {
  assertSafeTarget(environment)
  const pool = new Pool({
    connectionString: connectionString(environment),
    max: 1,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 5_000,
    application_name: "kore-identity-readiness",
  })

  try {
    return await runReadOnlyAudit(pool)
  } finally {
    await pool.end()
  }
}

async function main() {
  const report = await audit(process.env)
  console.log(JSON.stringify(report, null, 2))
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], "file:").href) {
  main().catch(() => {
    console.error("Identity audit failed. Check staging origin, database settings and schema.")
    process.exitCode = 1
  })
}
