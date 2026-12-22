CREATE TABLE "resume_files" (
	"key" varchar PRIMARY KEY NOT NULL,
	"userId" varchar NOT NULL,
	"content" "bytea" NOT NULL,
	"createdAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "job_listing_applications" ADD COLUMN "resumeFileKey" varchar;--> statement-breakpoint
ALTER TABLE "resume_files" ADD CONSTRAINT "resume_files_userId_users_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resume_files_owner_idx" ON "resume_files" USING btree ("userId");--> statement-breakpoint
ALTER TABLE "job_listing_applications" ADD CONSTRAINT "job_listing_applications_resumeFileKey_resume_files_key_fk" FOREIGN KEY ("resumeFileKey") REFERENCES "public"."resume_files"("key") ON DELETE no action ON UPDATE no action;