import Elysia from "elysia";
import { notificationsDismissHandler } from "./dismiss/notificationsDismissHandler";
import { notificationsUpdateHandler } from "./update/notificationsUpdateHandler";

/** One notification read or removed, grouped so `api.ts` adds one `.use()` (TS2589). */
export const notificationChangeRoutes = new Elysia()
  .use(notificationsUpdateHandler)
  .use(notificationsDismissHandler);
