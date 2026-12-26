import { auth } from "@/services/identity/session"

type UserPermission = 
  | "org:job_listings:create"
  | "org:job_listings:update"
  | "org:job_listings:delete"
  | "org:job_listings:change_status"
  | "org:job_listing_applications:change_rating"
  | "org:job_listing_applications:change_stage"

export async function hasOrgUserPermission
(permission: UserPermission) {
  const { has } = await auth()
  return has({ permission })
}
