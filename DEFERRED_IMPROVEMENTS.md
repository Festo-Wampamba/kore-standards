# Deferred & Declined Improvements

This document tracks code review suggestions that were acknowledged but deferred or declined for valid reasons during the development phase. This serves as a reference for future consideration.

Current product and data-boundary decisions are in [PRODUCT_VISION.md](./PRODUCT_VISION.md) and [ARCHITECTURE.md](./ARCHITECTURE.md); delivery gates are in [ROADMAP.md](./ROADMAP.md). This ledger preserves review history and does not override current code or the Phase 1 baseline.

---

## 📋 Deferred Improvements (To Implement Later)

### 1. Missing Error Handling Around Environment Variables

**Historical review item:** Issue #7

**Category:** Developer Experience  
**Priority:** Medium  
**Status:** ✅ IMPLEMENTED

**Original Issue:**
If environment variables are missing, `@t3-oss/env-nextjs` will throw, but error messages might not be clear to new developers.

**Action Taken:**
Added detailed comments to `src/data/env/server.ts` explaining required variables and validation behavior.

**Implementation:**

```typescript
/**
 * Server-side environment variables
 *
 * Required variables:
 * - DB_USER, DB_PASSWORD, DB_HOST, DB_PORT, DB_NAME
 *
 * These are validated at build/runtime. If missing, the application will not start.
 */
export const env = createEnv({...})
```

---

### 2. Inconsistent Index Strategy

**Historical review item:** Issue #8

**Category:** Performance Optimization  
**Priority:** Medium  
**Status:** ✅ IMPLEMENTED IN CURRENT SCHEMA; monitor usage before adding more

**Original Issue:**
Historical issue: the review saw only a district index. The current schema now includes status, organization, posted-at, city/district, and composite indexes.

**Decision:**
Will implement comprehensive indexing strategy as outlined in the suggested approach.

**Implementation Plan:**
Add indexes to `src/drizzle/schema/jobListing.ts`:

```typescript
(table) => [
  index("idx_job_listings_district").on(table.district),
  index("idx_job_listings_status").on(table.status),
  index("idx_job_listings_org_id").on(table.organizationId),
  index("idx_job_listings_posted_at").on(table.postedAt),
  index("idx_job_listings_status_district").on(table.status, table.district),
  index("idx_job_listings_status_posted").on(table.status, table.postedAt),
  index("idx_job_listings_featured")
    .on(table.isFeatured)
    .where(sql`${table.isFeatured} = true`),
];
```

**Timeline:** Before the launch gate
**Reason for Deferral:** Development database is small; indexes will be added when query performance becomes measurable and optimizable.

---

### 3. Missing Cascade Delete Documentation

**Historical review item:** Issue #10

**Category:** Documentation  
**Priority:** Low-Medium  
**Status:** ✅ IMPLEMENTED IN CURRENT SCHEMA

**Original Issue:**
Cascade delete behavior (`onDelete: "cascade"`) is not documented, making it unclear what happens when parent records are deleted.

**Decision:**
Inline comments document the cascade behavior in the job-listing and application schemas. Migration `0002_identity_cleanup.sql` also aligns resume, notification, and organization settings foreign keys with the cascade policy; verify retention and deletion behavior before launch.

**Implementation Plan:**

`src/drizzle/schema/jobListing.ts`:

```typescript
export const JobListingTable = pgTable("job_listings", {
  id,
  // CASCADE DELETE: When organization is deleted, all its job listings are automatically deleted
  organizationId: varchar()
    .references(() => OrganizationTable.id, { onDelete: "cascade" })
    .notNull(),
  // ... rest of schema
});
```

`src/drizzle/schema/jobListingApplication.ts`:

```typescript
export const JobListingApplicationTable = pgTable("job_listing_applications", {
  // CASCADE DELETE: When job listing is deleted, all applications are automatically deleted
  jobListingId: uuid()
    .references(() => JobListingTable.id, { onDelete: "cascade" })
    .notNull(),
  // CASCADE DELETE: When user is deleted, all their applications are automatically deleted
  userId: varchar()
    .references(() => UserTable.id, { onDelete: "cascade" })
    .notNull(),
  // ... rest of schema
});
```

**Timeline:** Verify with the retention and deletion policy
**Reason for Deferral:** The migration is present; product/privacy review must confirm that cascading identity cleanup is intended.

---

## 🚫 Declined Improvements (With Justification)

### 1. Database Connection Pool Configuration

**Historical review item:** Issue #4

**Category:** Performance & Production Readiness  
**Priority:** High (for production)  
**Status:** ⏸️ DEFERRED TO PRODUCTION

**Original Issue:**
Database connection not using explicit connection pool configuration, which could lead to connection exhaustion and poor performance under load.

**Decision:**
**Declined for development phase.** Will implement for production deployment.

**Justification:**

- Development environment has minimal concurrent connections
- Default Drizzle pooling is sufficient for development and testing
- Adding complexity now would not provide measurable benefit
- Production deployment will use cloud-managed databases with separate connection pooling requirements

**Production Implementation:**
Detailed implementation plan documented in [PRODUCTION_TODO.md - Section 5](./PRODUCTION_TODO.md#5-database-connection-pooling)

**Revisit When:**

- Preparing a production-like rehearsal
- Planning production infrastructure
- Load testing begins

---

### 2. Security: Database Credentials in Connection String

**Historical review item:** Issue #9

**Category:** Security  
**Priority:** Medium (for production)  
**Status:** ⏸️ DEFERRED TO PRODUCTION

**Original Issue:**
Database connection string contains credentials in plain text. In production, this poses security risks.

**Decision:**
**Declined for development phase.** Will implement SSL and secrets management for production.

**Justification:**

- Development database is local (Docker container) with no external exposure
- `.env` files are properly gitignored
- Adding SSL/TLS and secrets manager now would complicate local development
- Production will use managed database services (AWS RDS, Google Cloud SQL) with proper SSL

**Production Implementation:**
Detailed security enhancements documented in:

- [PRODUCTION_TODO.md - Section 1: Database Connection Security](./PRODUCTION_TODO.md#1-database-connection-security-ssltls)
- [PRODUCTION_TODO.md - Section 2: Credential Management](./PRODUCTION_TODO.md#2-credential-management--secrets-rotation)
- [PRODUCTION_TODO.md - Section 3: Logging Prevention](./PRODUCTION_TODO.md#3-database-connection-string-logging-prevention)

**Revisit When:**

- Preparing a production-like rehearsal
- Preparing for production deployment
- Security audit phase begins

---

## 📝 Documentation Improvements (In Progress)

### Medium-Priority Documentation Tasks

**From Code Review:** Comment on "MEDIUM-PRIORITY ISSUES"

**Status:** ✅ DOCUMENTED; keep synchronized with the current baseline

**Tasks:**

1. **Migration Strategy Documentation**
   - Status: ✅ Documented in PRODUCTION_TODO.md Section 9
   - Added rollback procedures
   - Created migration workflow guide

2. **Environment Variable Documentation**
   - Status: ✅ Completed
   - Created `.env.example` file
   - Added inline comments in `server.ts`

3. **Cascade Delete Documentation**
   - Status: ✅ Comments and `0002_identity_cleanup.sql` added
   - Verify retention and deletion behavior before launch

---

## ✅ Accepted & Implemented Improvements

### 1. Fix Critical Bug: OrganizationUserSettings Field Naming

**Historical review item:** Issue #1

**Status:** ✅ FIXED

**Changes Made:**

- Renamed `OrganizationTable` field to `organizationId` (camelCase)
- Updated primary key reference
- Fixed file: `src/drizzle/schema/organizationUserSettings.ts`

**Commit:** Historical batch; verify the current tree before relying on this note.

---

### 2. Fix Critical Bug: Wrong Field Mapping in Relations

**Historical review item:** Issue #2

**Status:** ✅ FIXED

**Changes Made:**

- Corrected organization relation to use `organizationId` instead of `userId`
- Fixed file: `src/drizzle/schema/organizationUserSettings.ts`

**Before:**

```typescript
organization: one(OrganizationTable, {
    fields: [OrganizationUserSettingsTable.userId], // WRONG
    references: [OrganizationTable.id],
}),
```

**After:**

```typescript
organization: one(OrganizationTable, {
    fields: [OrganizationUserSettingsTable.organizationId], // CORRECT
    references: [OrganizationTable.id],
}),
```

**Commit:** Historical batch; verify the current tree before relying on this note.

---

### 3. Downgrade Zod to Stable Version

**Historical review item:** Issue #5

**Status:** ✅ IMPLEMENTED

**Changes Made:**

- Upgraded `zod` to the stable Zod 4 line
- Updated file: `package.json`

**Reason:** Keep runtime validation on the supported stable release while the Clerk and Inngest integrations are upgraded.

**Commit:** Historical batch; verify the current tree before relying on this note.

---

### 4. Create .env.example File

**Historical review item:** Issue #3

**Status:** ✅ CREATED

**File Created:** `.env.example`

**Contents:**

```env
DB_USER=postgres
DB_PASSWORD=your_password_here
DB_HOST=localhost
DB_PORT=5432
DB_NAME=kore_standards
CLERK_SECRET_KEY=your_clerk_secret_key
CLERK_WEBHOOK_SECRET=your_clerk_webhook_secret
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=your_clerk_publishable_key
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_IN_FALLBACK_REDIRECT_URL=/
NEXT_PUBLIC_CLERK_SIGN_UP_FALLBACK_REDIRECT_URL=/
```

**Benefit:** New developers can now easily set up their environment by copying this template.

**Commit:** Historical batch; verify the current tree before relying on this note.

---

## 📊 Status summary

The original counts were a February 2026 snapshot and are retired. Current status is per item above: schema indexing and cascade comments are implemented; connection pooling and production credential hardening remain launch work.

The current migration journal also includes `0002_identity_cleanup.sql`; apply it through `pnpm db:migrate` rather than recreating identity data manually.

---

## 🎯 Next Review Cycle

**Planned For:** Before the launch gate in [ROADMAP.md](./ROADMAP.md)

**Focus Areas:**

1. Re-evaluate deferred performance improvements
2. Verify data retention and deletion behavior
3. Prepare the production security audit

---

**Last Updated:** Phase 1 stabilization review
**Maintained By:** Development Team  
**Related Documents:**

- Historical code review report (local artifact; not required for current setup)
- [Production TODO](./PRODUCTION_TODO.md)
- [Product vision](./PRODUCT_VISION.md)
- [Architecture](./ARCHITECTURE.md)
- [Roadmap](./ROADMAP.md)
