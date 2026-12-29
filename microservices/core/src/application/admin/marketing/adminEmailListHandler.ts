import Elysia from "elysia";
import { getDb } from "@persistence/db/client";
import { adminGuard } from "../_adminGuard";
import { emailListNumbers } from "../../emailUpdates/emailConsent";

/**
 * `GET /admin/marketing/email-list` → { data: EmailListNumbers } (PER-266).
 *
 * How many people can be sent marketing email now, by where and under which
 * campaign they joined, and how many unsubscribed or said no. Counts only: no
 * address ever leaves the database through this route. Read-only, so it
 * writes no audit row. Behind `adminGuard` like the rest of `/admin`.
 */
export const adminEmailListHandler = new Elysia()
  .use(adminGuard)
  .get("/admin/marketing/email-list", async () => ({
    data: await emailListNumbers(getDb()),
  }));
