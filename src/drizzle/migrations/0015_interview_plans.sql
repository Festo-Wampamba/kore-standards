CREATE TABLE "interview_plans" (
	"jobListingId" uuid NOT NULL,
	"userId" varchar NOT NULL,
	"slots" text[] DEFAULT '{}' NOT NULL,
	"pools" text[] DEFAULT '{}' NOT NULL,
	"candidateMail" boolean DEFAULT false NOT NULL,
	"recruiterMailId" varchar,
	"candidateSent" integer DEFAULT 0 NOT NULL,
	"recruiterSent" integer DEFAULT 0 NOT NULL,
	"reminded" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "interview_plans_jobListingId_userId_pk" PRIMARY KEY("jobListingId","userId")
);
--> statement-breakpoint
ALTER TABLE "interview_plans" ADD CONSTRAINT "interview_plan_application_fk" FOREIGN KEY ("jobListingId","userId") REFERENCES "public"."job_listing_applications"("jobListingId","userId") ON DELETE cascade ON UPDATE no action;