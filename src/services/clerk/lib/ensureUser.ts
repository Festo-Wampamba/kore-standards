import { currentUser } from "@clerk/nextjs/server"
import { eq } from "drizzle-orm"
import { db } from "@/drizzle/db"
import { UserTable } from "@/drizzle/schema"
import { insertUser } from "@/features/users/db/users"
import { insertUserNotificationSettings } from "@/features/users/db/userNotificationSettings"

export async function ensureUser(userId: string): Promise<boolean> {
  const stored = await db.query.UserTable.findFirst({
    where: eq(UserTable.id, userId), columns: { id: true },
  })
  if (!stored) {
    const user = await currentUser()
    const email = user?.primaryEmailAddress?.emailAddress
    if (!user || user.id !== userId || !email) return false
    await insertUser({
      id: userId, name: user.fullName ?? email, imageUrl: user.imageUrl, email,
      createdAt: new Date(user.createdAt), updatedAt: new Date(user.updatedAt),
    })
    await insertUserNotificationSettings({ userId })
  }
  return true
}
