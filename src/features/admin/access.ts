import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { UserTable } from "@/drizzle/schema"
import { staging } from "@/services/identity/policy"

export function appointed(id: string) {
  return process.env.APP_URL === staging && /^user_[a-zA-Z0-9]+$/.test(id) &&
    (process.env.KORE_ADMIN_IDS ?? "").split(",").some(value => value.trim() === id)
}

export async function activeAdmin(id: string) {
  if (!appointed(id)) return false
  const [user] = await db.select({ id: UserTable.id }).from(UserTable)
    .where(and(eq(UserTable.id, id), isNull(UserTable.suspendedAt)))
  return !!user
}

export async function suspended(id: string) {
  const [user] = await db.select({ at: UserTable.suspendedAt }).from(UserTable).where(eq(UserTable.id, id))
  return !!user?.at
}
