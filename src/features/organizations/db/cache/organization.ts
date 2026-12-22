import { getGlobalTag, getIdTag } from "@/lib/dataCache";
import { revalidateTag } from "next/cache";

export function getOrganizationGlobalTag() {
    return getGlobalTag("organizations");
}

export function getOrganizationIdTag(id: string) {
    return getIdTag("organizations", id);
}

export function revalidateOrganizationCache(id: string) {
    revalidateTag(getOrganizationGlobalTag(), { expire: 0 });
    revalidateTag(getOrganizationIdTag(id), { expire: 0 });
}