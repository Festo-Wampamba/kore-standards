import { db } from "@/drizzle/db";
import { IdentitySessionTable, IdentityLinkRequestTable, UserTable } from "@/drizzle/schema";
import { eq } from "drizzle-orm";
import { revalidateUserCache } from "./cache/users";

export async function insertUser(
  user: typeof UserTable.$inferInsert
): Promise<void> {
  await db.insert(UserTable).values(user).onConflictDoNothing();

  revalidateUserCache(user.id);
}

export async function updateUser(
  id: string,
  user: Partial<typeof UserTable.$inferInsert>
): Promise<void> {
  await db.transaction(async tx => {
    const [stored] = await tx.select({ email: UserTable.email }).from(UserTable)
      .where(eq(UserTable.id, id)).for("update");
    if (user.email && stored && stored.email.toLowerCase() !== user.email.toLowerCase()) {
      await tx.delete(IdentitySessionTable).where(eq(IdentitySessionTable.userId, id));
      await tx.delete(IdentityLinkRequestTable).where(eq(IdentityLinkRequestTable.userId, id));
    }
    await tx.update(UserTable).set(user).where(eq(UserTable.id, id));
  });

  revalidateUserCache(id);
}

export async function deleteUser(id: string): Promise<void> {
  await db.delete(UserTable).where(eq(UserTable.id, id));

  revalidateUserCache(id);
}