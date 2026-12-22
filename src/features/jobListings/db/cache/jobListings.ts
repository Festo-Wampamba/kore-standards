import { getGlobalTag, getIdTag, getOrganizationTag } from "@/lib/dataCache";
import { updateTag } from "next/cache";

export function getJobListingsGlobalTag() {
  return getGlobalTag("jobListings");
}

export function getJobListingOrganizationTag(organizationId: string) {
  return getOrganizationTag("jobListings", organizationId);
}

export function getJobListingIdTag(id: string) {
  return getIdTag("jobListings", id);
}

export function revalidateJobListingCache({
  id,
  organizationId,
}: {
  id: string;
  organizationId: string;
}) {
  updateTag(getJobListingsGlobalTag());
  updateTag(getJobListingOrganizationTag(organizationId));
  updateTag(getJobListingIdTag(id));
}
