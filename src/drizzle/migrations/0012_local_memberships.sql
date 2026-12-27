ALTER TABLE "organization_memberships" ADD COLUMN "importedPermissions" varchar[];
--> statement-breakpoint
UPDATE organization_memberships m
SET "importedPermissions" = ARRAY(
  SELECT jsonb_array_elements_text(member->'permissions')
  FROM jsonb_array_elements(a.snapshot->'members') member
  WHERE member->>'userId'=m."userId" AND member->>'role'=m.role::text
)
FROM employer_access a WHERE a."organizationId"=m."organizationId";
