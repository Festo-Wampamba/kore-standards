import { getGlobalTag, getIdTag } from "@/lib/dataCache";
import { revalidateTag } from "next/cache";

export function getUserNotificationSettingsGlobalTag() {
    return getGlobalTag("userNotificationSettings");
}

export function getUserNotificationSettingsIdTag(userId: string) {
    return getIdTag("userNotificationSettings", userId);
}

export function revalidateUserNotificationSettingsCache(id: string) {
    revalidateTag(getUserNotificationSettingsGlobalTag(), { expire: 0 });
    revalidateTag(getUserNotificationSettingsIdTag(id), { expire: 0 });
}