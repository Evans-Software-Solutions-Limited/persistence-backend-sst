import { getDb } from "@persistence/db/client";
import type { SchedulerJob } from "../coachScheduler";
import {
  withdrawDeletedAccounts,
  withoutAddressInErrors,
} from "../../../emailUpdates/emailConsent";
import { syncEmailList } from "../../../emailUpdates/emailListSync";

/**
 * PER-266: copies marketing-email changes Resend doesn't have yet (a push
 * that failed, or a withdrawal made while Resend was down) to the Resend
 * list, and first withdraws any subscribed account that has been deleted.
 * Sends no email.
 */
/** The jobs after this one must still get their turn in the 300 s run. */
export const EMAIL_LIST_SYNC_BUDGET_MS = 60_000;

export const emailListSyncJob: SchedulerJob = {
  name: "email_list_sync",
  cadence: "tick",
  async run(ctx) {
    const own = Date.now() + EMAIL_LIST_SYNC_BUDGET_MS;
    // The scheduler logs whatever a job throws, and a database error's
    // message carries the address.
    return withoutAddressInErrors(async () => {
      const db = getDb();
      const deleted = await withdrawDeletedAccounts(db);
      const pushed = await syncEmailList(db, {
        deadline: Math.min(own, ctx.deadline ?? own),
      });
      return {
        synced: pushed.synced,
        failed: pushed.failed + deleted.failed,
        withdrawn: deleted.withdrawn,
      };
    });
  },
};
