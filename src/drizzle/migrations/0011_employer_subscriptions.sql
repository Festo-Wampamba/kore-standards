CREATE TABLE "employer_subscriptions" (
	"organizationId" varchar PRIMARY KEY NOT NULL,
	"slug" varchar NOT NULL,
	"features" varchar[] NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"expiresAt" timestamp with time zone,
	"revision" integer DEFAULT 1 NOT NULL,
	"updatedAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "employer_subscriptions" ADD CONSTRAINT "employer_subscriptions_organizationId_organizations_id_fk" FOREIGN KEY ("organizationId") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;
--> statement-breakpoint
INSERT INTO employer_subscriptions ("organizationId", slug, features)
SELECT "organizationId", snapshot->>'slug', ARRAY(SELECT jsonb_array_elements_text(snapshot->'features'))
FROM employer_access;
