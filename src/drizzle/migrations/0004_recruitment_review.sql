ALTER TABLE "organizations" ADD COLUMN "verifiedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "verifiedBy" varchar;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "reviewRequest" text;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "requestedBy" varchar;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "reviewToken" varchar;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "reviewerId" varchar;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "approvalNote" text;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "approvedBy" varchar;--> statement-breakpoint
ALTER TABLE "job_listings" ADD COLUMN "approvedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "job_listing_applications" ADD COLUMN "reviewedBy" varchar;--> statement-breakpoint
ALTER TABLE "job_listing_applications" ADD COLUMN "reviewNote" text;--> statement-breakpoint
ALTER TABLE "job_listing_applications" ADD COLUMN "introducedAt" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "job_listing_applications" ADD COLUMN "stageChangedBy" varchar;