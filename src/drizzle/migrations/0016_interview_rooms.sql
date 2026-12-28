CREATE TABLE "interview_rooms" (
	"jobListingId" uuid NOT NULL,
	"userId" varchar NOT NULL,
	"version" integer NOT NULL,
	"expiresAt" timestamp with time zone NOT NULL,
	"offer" text,
	"answer" text,
	"prompt" text,
	"response" text,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "interview_rooms_jobListingId_userId_version_pk" PRIMARY KEY("jobListingId","userId","version")
);
--> statement-breakpoint
CREATE TABLE "panel_cards" (
	"jobListingId" uuid NOT NULL,
	"userId" varchar NOT NULL,
	"reviewerId" varchar NOT NULL,
	"technical" integer NOT NULL,
	"communication" integer NOT NULL,
	"problemSolving" integer NOT NULL,
	"evidence" text NOT NULL,
	"recommendation" varchar NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "panel_cards_jobListingId_userId_reviewerId_pk" PRIMARY KEY("jobListingId","userId","reviewerId")
);
--> statement-breakpoint
ALTER TABLE "interview_rooms" ADD CONSTRAINT "room_confirmed_event_fk" FOREIGN KEY ("jobListingId","userId","version") REFERENCES "public"."hiring_events"("jobListingId","userId","version") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "panel_cards" ADD CONSTRAINT "panel_cards_reviewerId_users_id_fk" FOREIGN KEY ("reviewerId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "panel_cards" ADD CONSTRAINT "panel_application_fk" FOREIGN KEY ("jobListingId","userId") REFERENCES "public"."job_listing_applications"("jobListingId","userId") ON DELETE cascade ON UPDATE no action;