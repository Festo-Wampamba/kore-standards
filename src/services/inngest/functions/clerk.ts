import { revokeTrialSessions } from "@/services/identity/lifecycle";
import { eventType } from "inngest";
import { signedEnvelope, verifyClerk } from "../verifyClerk";
import { inngest } from "../client";
import { env } from "@/data/env/server";
import { NonRetriableError } from "inngest";
import { deleteUser, insertUser, updateUser } from "@/features/users/db/users";
import { insertUserNotificationSettings } from "@/features/users/db/userNotificationSettings";
import { deleteOrganization, insertOrganization, updateOrganization } from "@/features/organizations/db/users";

export const clerkCreateUser = inngest.createFunction(
  {
    id: "clerk/create-db-user", name: "Clerk - Create DB User",
    triggers: [eventType("clerk/user.created", { schema: signedEnvelope })],
  },
  async ({ event, step }) => {
    const payload = await step.run("verify-webhook", async () => {
      try {
        return verifyClerk(event.data, "user.created", env.CLERK_WEBHOOK_SECRET);
      } catch {
        throw new NonRetriableError("Invalid webhook");
      }
    });

    const userId = await step.run("create-user", async () => {
      const userData = payload;
      const email = userData.email_addresses.find(
        (email) => email.id === userData.primary_email_address_id,
      );

      if (email == null) {
        throw new NonRetriableError("No primary email address found");
      }

      await insertUser({
        id: userData.id,
        name: [userData.first_name, userData.last_name].filter(Boolean).join(" ") || email.email_address,
        imageUrl: userData.image_url,
        email: email.email_address,
        createdAt: new Date(userData.created_at),
        updatedAt: new Date(userData.updated_at),
      });

      return userData.id;
    });

    await step.run("create-user-notification-settings", async () => {
      await insertUserNotificationSettings({ userId });
    });
  },
);

export const clerkUpdateUser = inngest.createFunction(
  {
    id: "clerk/update-db-user", name: "Clerk - Update DB User",
    triggers: [eventType("clerk/user.updated", { schema: signedEnvelope })],
  },
  async ({ event, step }) => {
    const payload = await step.run("verify-webhook", async () => {
      try {
        return verifyClerk(event.data, "user.updated", env.CLERK_WEBHOOK_SECRET);
      } catch {
        throw new NonRetriableError("Invalid webhook");
      }
    });

    const primary = payload.email_addresses.find(address => address.id === payload.primary_email_address_id);
    if (payload.banned || payload.locked || primary?.verification?.status !== "verified") {
      await step.run("revoke-linked-sessions", () => revokeTrialSessions(payload.id, new Date(payload.updated_at)));
    }

    await step.run("update-user", async () => {
      const userData = payload;
      const email = userData.email_addresses.find(
        (email) => email.id === userData.primary_email_address_id,
      );

      if (email == null) {
        throw new NonRetriableError("No primary email address found");
      }

      await updateUser(userData.id, {
        name: [userData.first_name, userData.last_name].filter(Boolean).join(" ") || email.email_address,
        imageUrl: userData.image_url,
        email: email.email_address,
        updatedAt: new Date(userData.updated_at),
      });
    });
  },
);

export const clerkDeleteUser = inngest.createFunction(
  {
    id: "clerk/delete-db-user", name: "Clerk - Delete DB User",
    triggers: [eventType("clerk/user.deleted", { schema: signedEnvelope })],
  },
  async ({ event, step }) => {
    const payload = await step.run("verify-webhook", async () => {
      try {
        return verifyClerk(event.data, "user.deleted", env.CLERK_WEBHOOK_SECRET);
      } catch {
        throw new NonRetriableError("Invalid webhook");
      }
    });

    await step.run("delete-user", async () => {
      const { id } = payload;

      if (id == null) {
        throw new NonRetriableError("No id found");
      }

      await deleteUser(id);
    });
  },
);

export const clerkCreateOrganization = inngest.createFunction(
  {
    id: "clerk/create-db-organization",
    name: "Clerk - Create DB Organization",
    triggers: [eventType("clerk/organization.created", { schema: signedEnvelope })],
  },
  async ({ event, step }) => {
    const payload = await step.run("verify-webhook", async () => {
      try {
        return verifyClerk(event.data, "organization.created", env.CLERK_WEBHOOK_SECRET);
      } catch {
        throw new NonRetriableError("Invalid webhook");
      }
    });

    await step.run("create-organization", async () => {
      const OrgData = payload;

      await insertOrganization({
        id: OrgData.id,
        name: OrgData.name,
        imageUrl: OrgData.image_url,
        createdAt: new Date(OrgData.created_at),
        updatedAt: new Date(OrgData.updated_at),
      });
    });
  },
);

export const clerkUpdateOrganization = inngest.createFunction(
  {
    id: "clerk/update-db-organization", name: "Clerk - Update DB Organization",
    triggers: [eventType("clerk/organization.updated", { schema: signedEnvelope })],
  },
  async ({ event, step }) => {
    const payload = await step.run("verify-webhook", async () => {
      try {
        return verifyClerk(event.data, "organization.updated", env.CLERK_WEBHOOK_SECRET);
      } catch {
        throw new NonRetriableError("Invalid webhook");
      }
    });

    await step.run("update-organization", async () => {
      const orgData = payload;

      await updateOrganization(orgData.id, {
        name: orgData.name,
        imageUrl: orgData.image_url,
        updatedAt: new Date(orgData.updated_at),
      });
    });
  },
);

export const clerkDeleteOrganization = inngest.createFunction(
  {
    id: "clerk/delete-db-organization", name: "Clerk - Delete DB Organization",
    triggers: [eventType("clerk/organization.deleted", { schema: signedEnvelope })],
  },
  async ({ event, step }) => {
    const payload = await step.run("verify-webhook", async () => {
      try {
        return verifyClerk(event.data, "organization.deleted", env.CLERK_WEBHOOK_SECRET);
      } catch {
        throw new NonRetriableError("Invalid webhook");
      }
    });

    await step.run("delete-organization", async () => {
      const { id } = payload;

      if (id == null) {
        throw new NonRetriableError("No id found");
      }
      await deleteOrganization(id);
    });
  },
);