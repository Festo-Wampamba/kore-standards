CREATE TABLE "admin_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actorId" varchar NOT NULL,
	"action" varchar NOT NULL,
	"targetId" varchar NOT NULL,
	"reason" varchar(200) NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "suspendedAt" timestamp with time zone;