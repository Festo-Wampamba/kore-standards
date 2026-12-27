import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import pg from "pg"
import { backfill } from "../scripts/identity-backfill.mjs"

const id = (prefix: "user" | "org") => `${prefix}_${randomUUID().replaceAll("-", "")}`

type ClerkUser = {
  id: string
  first_name: string | null
  last_name: string | null
  primary_email_address_id: string
  email_addresses: Array<{
    id: string
    email_address: string
    verification: { status: string }
  }>
  image_url: string
  created_at: number
  updated_at: number
}

type ClerkOrganization = {
  id: string
  name: string
  image_url: string
  created_at: number
  updated_at: number
}

function userRecord(userId: string, email: string, createdAt: number, updatedAt: number): ClerkUser {
  return {
    id: userId,
    first_name: "Amina",
    last_name: "Nabirye",
    primary_email_address_id: "primary-email",
    email_addresses: [
      {
        id: "secondary-email",
        email_address: `${userId}@secondary.example.invalid`,
        verification: { status: "verified" },
      },
      {
        id: "primary-email",
        email_address: email,
        verification: { status: "verified" },
      },
    ],
    image_url: "https://images.example.invalid/amina.png",
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

function organizationRecord(
  organizationId: string,
  name: string,
  createdAt: number,
  updatedAt: number,
): ClerkOrganization {
  return {
    id: organizationId,
    name,
    image_url: "https://images.example.invalid/organization.png",
    created_at: createdAt,
    updated_at: updatedAt,
  }
}

function databaseClient() {
  return new pg.Client({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  })
}

async function snapshot(client: pg.Client, userIds: string[], organizationIds: string[]) {
  const [users, organizations, notificationSettings, organizationSettings, memberships, links] = await Promise.all([
    client.query(`
      SELECT id, email, name, "imageUrl", "createdAt", "updatedAt"
      FROM users
      WHERE id = ANY($1::text[])
      ORDER BY id
    `, [userIds]),
    client.query(`
      SELECT id, name, "imageUrl", "verifiedAt", "createdAt", "updatedAt"
      FROM organizations
      WHERE id = ANY($1::text[])
      ORDER BY id
    `, [organizationIds]),
    client.query(`
      SELECT "userId", "newJobEmailNotifications", "aiPrompt"
      FROM user_notification_settings
      WHERE "userId" = ANY($1::text[])
      ORDER BY "userId"
    `, [userIds]),
    client.query(`
      SELECT "userId", "organizationId", "newApplicationEmailNotification", "minimumRating"
      FROM organization_user_settings
      WHERE "userId" = ANY($1::text[])
        AND "organizationId" = ANY($2::text[])
      ORDER BY "userId", "organizationId"
    `, [userIds, organizationIds]),
    client.query(`
      SELECT "userId", "organizationId", role
      FROM organization_memberships
      WHERE "userId" = ANY($1::text[])
        AND "organizationId" = ANY($2::text[])
      ORDER BY "userId", "organizationId"
    `, [userIds, organizationIds]),
    client.query(`
      SELECT "subjectKey", "userId"
      FROM identity_links
      WHERE "userId" = ANY($1::text[])
      ORDER BY "userId", "subjectKey"
    `, [userIds]),
  ])

  return {
    users: users.rows,
    organizations: organizations.rows,
    notificationSettings: notificationSettings.rows,
    organizationSettings: organizationSettings.rows,
    memberships: memberships.rows,
    links: links.rows,
  }
}

test("Clerk identity backfill previews safely, applies idempotently, and rejects conflicts atomically", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)

  const client = databaseClient()
  await client.connect()

  const userIds = [id("user"), id("user")]
  const organizationIds = [id("org"), id("org")]
  const createdAt = Date.UTC(2026, 0, 2, 8, 30, 0, 123)
  const updatedAt = Date.UTC(2026, 0, 3, 10, 45, 0, 456)
  const records = {
    users: [
      userRecord(userIds[0], "amina.one@example.invalid", createdAt, updatedAt),
      userRecord(userIds[1], "amina.two@example.invalid", createdAt + 1_000, updatedAt + 1_000),
    ],
    organizations: [
      organizationRecord(organizationIds[0], "Kampala Health Cooperative", createdAt, updatedAt),
      organizationRecord(organizationIds[1], "Gulu Skills Network", createdAt + 1_000, updatedAt + 1_000),
    ],
  }

  t.after(async () => {
    await client.query('DELETE FROM "organizations" WHERE id = ANY($1::text[])', [organizationIds])
    await client.query('DELETE FROM "users" WHERE id = ANY($1::text[])', [userIds])
    await client.end()
  })

  const beforePreview = await snapshot(client, userIds, organizationIds)
  const preview = await backfill(client, records, false)
  assert.deepEqual(await snapshot(client, userIds, organizationIds), beforePreview)

  await backfill(client, records, preview.plan)
  const afterApply = await snapshot(client, userIds, organizationIds)
  assert.equal(afterApply.users.length, records.users.length)
  assert.equal(afterApply.organizations.length, records.organizations.length)
  assert.deepEqual(afterApply.notificationSettings, records.users.map(user => ({
    userId: user.id,
    newJobEmailNotifications: false,
    aiPrompt: null,
  })).sort((a, b) => a.userId.localeCompare(b.userId)))
  assert.deepEqual(afterApply.memberships, [])
  assert.deepEqual(afterApply.links, [])
  assert.equal(afterApply.organizations.every(organization => organization.verifiedAt === null), true)

  await client.query(`
    UPDATE user_notification_settings
    SET "newJobEmailNotifications" = true, "aiPrompt" = $2
    WHERE "userId" = $1
  `, [userIds[0], "Prefer verified health-sector roles"])
  await client.query(`
    INSERT INTO organization_user_settings
      ("userId", "organizationId", "newApplicationEmailNotification", "minimumRating")
    VALUES ($1, $2, true, 4)
  `, [userIds[0], organizationIds[0]])
  const preserved = await snapshot(client, userIds, organizationIds)

  const repeatPreview = await backfill(client, records, false)
  assert.deepEqual(await snapshot(client, userIds, organizationIds), preserved)
  await backfill(client, records, repeatPreview.plan)
  assert.deepEqual(await snapshot(client, userIds, organizationIds), preserved)

  const conflictUserIds = [id("user"), id("user")]
  const conflictOrganizationId = id("org")
  const conflictRecords = {
    users: [
      userRecord(conflictUserIds[0], "CaseConflict@example.invalid", createdAt, updatedAt),
      userRecord(conflictUserIds[1], "caseconflict@example.invalid", createdAt, updatedAt),
    ],
    organizations: [
      organizationRecord(conflictOrganizationId, "Should Roll Back", createdAt, updatedAt),
    ],
  }

  await assert.rejects(() => backfill(client, conflictRecords, false))
  assert.deepEqual(
    await snapshot(client, conflictUserIds, [conflictOrganizationId]),
    {
      users: [],
      organizations: [],
      notificationSettings: [],
      organizationSettings: [],
      memberships: [],
      links: [],
    },
  )
  assert.deepEqual(await snapshot(client, userIds, organizationIds), preserved)
})
