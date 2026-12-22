CREATE TABLE "hiring_events" (
	"jobListingId" uuid NOT NULL,
	"userId" varchar NOT NULL,
	"version" integer NOT NULL,
	"actorId" varchar NOT NULL,
	"kind" varchar NOT NULL,
	"message" text NOT NULL,
	"scheduledAt" timestamp with time zone,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "hiring_events_jobListingId_userId_version_pk" PRIMARY KEY("jobListingId","userId","version")
);
--> statement-breakpoint
ALTER TABLE "hiring_events" ADD CONSTRAINT "hiring_application_fk" FOREIGN KEY ("jobListingId","userId") REFERENCES "public"."job_listing_applications"("jobListingId","userId") ON DELETE cascade ON UPDATE no action;