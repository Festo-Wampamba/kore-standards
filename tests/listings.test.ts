import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import test from "node:test"
import {
  getFeaturedListingLimit,
  getPublishedListingLimit,
} from "../src/features/jobListings/lib/planLimits"
import { normalizeJobListingLocation } from "../src/features/jobListings/lib/utils"

test("plan limits choose the highest entitled published tier", () => {
  assert.equal(
    getPublishedListingLimit({ post1: false, post3: false, post15: false }),
    null,
  )
  assert.equal(
    getPublishedListingLimit({ post1: true, post3: false, post15: false }),
    1,
  )
  assert.equal(
    getPublishedListingLimit({ post1: true, post3: true, post15: false }),
    3,
  )
  assert.equal(
    getPublishedListingLimit({ post1: true, post3: true, post15: true }),
    15,
  )
})

test("featured limits distinguish one listing from unlimited", () => {
  assert.equal(getFeaturedListingLimit({ one: false, unlimited: false }), null)
  assert.equal(getFeaturedListingLimit({ one: true, unlimited: false }), 1)
  assert.equal(
    getFeaturedListingLimit({ one: false, unlimited: true }),
    Number.POSITIVE_INFINITY,
  )
})

test("remote listing normalization clears physical location", () => {
  assert.deepEqual(
    normalizeJobListingLocation({
      locationRequirement: "remote",
      city: "Kampala",
      district: "Kampala",
    }),
    {
      locationRequirement: "remote",
      city: null,
      district: null,
    },
  )

  const local = {
    locationRequirement: "hybrid" as const,
    city: "Kampala",
    district: "Kampala",
  }
  assert.deepEqual(normalizeJobListingLocation(local), local)
})

test(
  "organization lock prevents concurrent publish and feature over-allocation",
  { skip: process.env.RUN_DB_TESTS !== "1" },
  async () => {
    assert.match(process.env.DB_NAME ?? "", /_test$/)
    const [{ db }, schema, transactional] = await Promise.all([
      import("../src/drizzle/db"),
      import("../src/drizzle/schema"),
      import("../src/features/jobListings/db/transactionalJobListings"),
    ])
    const { and, count, eq } = await import("drizzle-orm")
    const organizationId = `listing-test-${randomUUID()}`

    await db.insert(schema.OrganizationTable).values({
      id: organizationId,
      name: "Listing transaction test", verifiedAt: new Date(),
    })

    try {
      const [first, second] = await db
        .insert(schema.JobListingTable)
        .values([
          {
            organizationId,
            title: "Concurrency A",
            description: "A",
            locationRequirement: "remote",
            experienceLevel: "junior",
            type: "full-time",
            status: "draft", approvedAt: new Date(),
          },
          {
            organizationId,
            title: "Concurrency B",
            description: "B",
            locationRequirement: "remote",
            experienceLevel: "junior",
            type: "full-time",
            status: "draft", approvedAt: new Date(),
          },
        ])
        .returning({ id: schema.JobListingTable.id })

      assert.deepEqual(await transactional.toggleJobListingFeaturedAtomically({
        id: first.id, organizationId, maxFeatured: 1,
      }), { ok: false, reason: "not_published" })

      const publishResults = await Promise.all(
        [first.id, second.id].map((id) =>
          transactional.toggleJobListingStatusAtomically({
            id,
            organizationId,
            maxPublished: 1,
          }),
        ),
      )

      assert.equal(publishResults.filter((result) => result.ok).length, 1)
      const [published] = await db
        .select({ count: count() })
        .from(schema.JobListingTable)
        .where(
          and(
            eq(schema.JobListingTable.organizationId, organizationId),
            eq(schema.JobListingTable.status, "published"),
          ),
        )
      assert.equal(published?.count, 1)

      // A wrong organization cannot mutate the listing, even with capacity.
      const wrongOrganization = await transactional.toggleJobListingStatusAtomically({
        id: first.id,
        organizationId: `${organizationId}-other`,
        maxPublished: 1,
      })
      assert.deepEqual(wrongOrganization, { ok: false, reason: "not_found" })

      await db
        .update(schema.JobListingTable)
        .set({ status: "published" })
        .where(eq(schema.JobListingTable.organizationId, organizationId))

      const featureResults = await Promise.all(
        [first.id, second.id].map((id) =>
          transactional.toggleJobListingFeaturedAtomically({
            id,
            organizationId,
            maxFeatured: 1,
          }),
        ),
      )
      assert.equal(featureResults.filter((result) => result.ok).length, 1)

      const [featured] = await db
        .select({ count: count() })
        .from(schema.JobListingTable)
        .where(
          and(
            eq(schema.JobListingTable.organizationId, organizationId),
            eq(schema.JobListingTable.isFeatured, true),
          ),
        )
      assert.equal(featured?.count, 1)
      const promoted = featureResults.find(result => result.ok)
      assert.ok(promoted?.ok)
      const target = { id: promoted.listing.id, organizationId }
      const toggleFeature = transactional.toggleJobListingFeaturedAtomically
      const toggleStatus = transactional.toggleJobListingStatusAtomically
      assert.ok((await toggleFeature({ ...target, maxFeatured: null })).ok)
      assert.deepEqual(await toggleFeature({ ...target, maxFeatured: null }), {
        ok: false, reason: "limit_reached",
      })
      assert.ok((await toggleFeature({ ...target, maxFeatured: 1 })).ok)
      assert.ok((await toggleStatus({ ...target, maxPublished: null })).ok)
      const delisted = await db.query.JobListingTable.findFirst({
        where: eq(schema.JobListingTable.id, target.id),
      })
      assert.equal(delisted?.status, "delisted")
      assert.equal(delisted?.isFeatured, false)
      assert.deepEqual(await toggleStatus({ ...target, maxPublished: null }), {
        ok: false, reason: "limit_reached",
      })
    } finally {
      await db
        .delete(schema.OrganizationTable)
        .where(eq(schema.OrganizationTable.id, organizationId))
      await db.$client.end()
    }
  },
)
