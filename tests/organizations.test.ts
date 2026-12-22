import test from "node:test"
import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { inArray } from "drizzle-orm"

test("switching organizations resolves the active employer and rejects old listing links", {
  skip: process.env.RUN_DB_TESTS !== "1",
}, async t => {
  assert.match(process.env.DB_NAME ?? "", /_test$/)
  const { db } = await import("../src/drizzle/db")
  const { OrganizationTable, JobListingTable } = await import("../src/drizzle/schema")
  const { employerDestination, employerListing } = await import("../src/app/employer/_routing")
  const [a, b] = [randomUUID(), randomUUID()]
  t.after(async () => {
    await db.delete(OrganizationTable).where(inArray(OrganizationTable.id, [a, b]))
    await db.$client.end()
  })
  await db.insert(OrganizationTable).values([a,b].map(id => ({ id, name: id })))
  assert.equal(await employerDestination(b), "/employer/job-listings/new")
  const add = async (organizationId: string) => {
    const [row] = await db.insert(JobListingTable).values({
      organizationId, title: "Test", description: "Job", type: "full-time",
      experienceLevel: "junior", locationRequirement: "remote",
    }).returning({ id: JobListingTable.id })
    return row.id
  }
  const first = await add(a)
  const second = await add(b)
  assert.equal(await employerDestination(a), "/employer/job-listings/" + first)
  assert.equal(await employerListing(first, b), undefined)
  assert.equal(await employerListing("invalid", b), undefined)
  assert.equal(await employerDestination(b), "/employer/job-listings/" + second)
  assert.equal((await employerListing(second, b))?.organizationId, b)
  assert.equal(await employerListing(second, a), undefined)
  assert.equal((await employerListing(first, a))?.organizationId, a)
})
