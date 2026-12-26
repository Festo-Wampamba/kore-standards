"use server";

import { ensureOrganization } from "@/services/clerk/lib/ensureOrganization";
import { getCurrentOrganization } from "@/services/clerk/lib/getCurrentAuth";
import { hasOrgUserPermission } from "@/services/clerk/lib/orgUserPermissions";
import { redirect } from "next/navigation";
import z from "zod";
import { revalidateJobListingCache } from "../db/cache/jobListings";
import {
  insertJobListing,
  updateJobListing as updatedJobListingDb,
  deleteJobListing as deleteJobListingDb,
} from "../db/jobListings";
import {
  toggleJobListingFeaturedAtomically,
  toggleJobListingStatusAtomically,
} from "../db/transactionalJobListings";
import { jobListingSchema } from "./schemas";
import {
  getFeaturedListingLimitFromPlan,
  getPublishedListingLimitFromPlan,
} from "../lib/planfeatureHelpers";

export async function createJobListing(
  expectedOrgId: string,
  unsafeData: z.infer<typeof jobListingSchema>,
) {
  const { orgId } = await getCurrentOrganization();

  if (!orgId || orgId !== expectedOrgId) {
    return {
      error: true,
      message:
        "Your active organization changed. Reopen the form before creating a listing.",
    };
  }

  if (!(await hasOrgUserPermission("org:job_listings:create"))) {
    return {
      error: true,
      message:
        "Access Denied: You do not have permission to create a job listing.",
    };
  }

  const { success, data } = jobListingSchema.safeParse(unsafeData);

  if (!success) {
    return {
      error: true,
      message: "Validation Error: Invalid job listing data provided.",
    };
  }

  await ensureOrganization(orgId);
  const jobListing = await insertJobListing({
    ...data,
    organizationId: orgId,
    status: "draft",
  });

  redirect(`/employer/job-listings/${jobListing.id}`);
}

export async function updateJobListing(
  id: string,
  unsafeData: z.infer<typeof jobListingSchema>,
) {
  const { orgId } = await getCurrentOrganization();

  if (!orgId || !z.uuid().safeParse(id).success || !(await hasOrgUserPermission("org:job_listings:update"))) {
    return {
      error: true,
      message:
        "Access Denied: You do not have permission to update this job listing!",
    };
  }

  const { success, data } = jobListingSchema.safeParse(unsafeData);

  if (!success) {
    return {
      error: true,
      message: "Validation Error: Invalid job listing data provided.",
    };
  }

  const updatedJobListing = await updatedJobListingDb(
    id,
    orgId,
    data,
  );
  if (updatedJobListing == null) {
    return {
      error: true,
      message:
        "This listing is unavailable or has applications. Create a new listing to change an occupied role.",
    };
  }

  redirect(`/employer/job-listings/${updatedJobListing.id}`);
}

export async function toggleJobListingStatus(id: string) {
  const error = {
    error: true,
    message:
      "Access Denied: You do not have permission to update this job listing status",
  };
  const { orgId } = await getCurrentOrganization();
  if (!orgId || !z.uuid().safeParse(id).success) return error;

  if (!(await hasOrgUserPermission("org:job_listings:change_status"))) {
    return error;
  }

  const result = await toggleJobListingStatusAtomically({
    id,
    organizationId: orgId,
    maxPublished: await getPublishedListingLimitFromPlan(),
  });
  if (!result.ok) {
    return {
      error: true,
      message:
        result.reason === "unverified" ? "Request KORE verification before publishing or featuring this role." :
        result.reason === "limit_reached"
          ? "You must upgrade your plan to publish more job listings."
          : error.message,
    };
  }

  revalidateJobListingCache(result.listing);
  return { error: false };
}

export async function toggleJobListingFeatured(id: string) {
  const error = {
    error: true,
    message:
      "You do not have permission to feature this listing.",
  };
  const { orgId } = await getCurrentOrganization();
  if (!orgId || !z.uuid().safeParse(id).success) return error;

  if (!(await hasOrgUserPermission("org:job_listings:change_status"))) {
    return error;
  }

  const result = await toggleJobListingFeaturedAtomically({
    id,
    organizationId: orgId,
    maxFeatured: await getFeaturedListingLimitFromPlan(),
  });
  if (!result.ok) {
    return {
      error: true,
      message:
        result.reason === "unverified" ? "Request KORE verification before publishing or featuring this role." :
        result.reason === "limit_reached"
          ? "You must upgrade your plan to feature more job listings."
          : result.reason === "not_published"
            ? "Only published job listings can be featured."
            : error.message,
    };
  }

  revalidateJobListingCache(result.listing);
  return { error: false };
}

export async function deleteJobListing(id: string) {
  const error = {
    error: true,
    message: "You don't have permission to delete this job listing",
  }
  const { orgId } = await getCurrentOrganization()
  if (orgId == null || !z.uuid().safeParse(id).success) return error

  if (!(await hasOrgUserPermission("org:job_listings:delete"))) {
    return error
  }

  const deletedJobListing = await deleteJobListingDb(id, orgId)
  if (deletedJobListing == null) return error

  redirect("/employer")
}
