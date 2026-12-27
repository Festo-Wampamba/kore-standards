CREATE TABLE "zitadel_admins" (
	"subjectKey" varchar PRIMARY KEY NOT NULL,
	"email" varchar NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "zitadel_admins_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "identity_sessions" ADD COLUMN "mfaSubjectKey" varchar;