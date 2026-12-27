import { cleanUpClientCopies } from "../../../clientWorkouts/cleanUpCopies";
import { NotificationRepository } from "../../../repositories/notificationRepository";
import type { SchedulerJob } from "../coachScheduler";

/** PER-262: pushes of a coach's change whose chat reply never came. */
export const heldPushesJob: SchedulerJob = {
  name: "held_pushes",
  cadence: "tick",
  async run({ now, dispatcher }) {
    const due = await new NotificationRepository().claimHeldPushes(now);
    for (const row of due) await dispatcher.dispatchExisting(row.userId, row);
    return { sent: due.length };
  },
};

/** PER-231: clients' copies of workouts that nothing uses any more. */
export const clientCopiesJob: SchedulerJob = {
  name: "client_workout_copies",
  cadence: "daily",
  async run({ now }) {
    return { deleted: await cleanUpClientCopies(now) };
  },
};
