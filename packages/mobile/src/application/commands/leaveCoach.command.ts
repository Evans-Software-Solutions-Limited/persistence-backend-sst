/**
 * Leaving a coach (spec 25, AC-4.2): what the phone forgets once the server
 * has ended the relationship. The server's teardown is
 * `endCoachClientRelationship`; this drops the phone's copies of the same
 * things, so nothing of theirs shows until the next reads arrive.
 *
 * Kept, as on the server: habits, goals and everything the athlete logged.
 */
import type { SyncQueueEntry, StoragePort } from "@/domain/ports/storage.port";
import { homeWorkFromCoach } from "@/domain/services/homeCoach.service";
import {
  FORM_DISMISSAL_ENTITY,
  FORM_RESPONSE_ENTITY,
} from "./athleteForms.command";
import { MY_SESSION_ANSWER_ENTITY } from "./coachCalendar.command";
import { MY_RESOURCE_OPENED_ENTITY } from "./coachResources.command";
import {
  NUTRITION_PLAN_ASSIGNMENT_ENTITY,
  SHOPPING_LIST_PLAN_ENTITY,
} from "./nutritionPlans.command";

export type LeftCoach = {
  relationshipId: string;
  /** The coach's user id. */
  trainerId: string;
};

/**
 * Drop this coach's data and any queued write that only they would have
 * seen. A write already on its way is left to finish; the drain settles the
 * server's refusal ({@link isGoneCoachWrite} and the forms and sessions ones).
 */
export function forgetCoachCommand(
  storage: StoragePort,
  userId: string,
  { relationshipId, trainerId }: LeftCoach,
): void {
  const theirs = (x: { coach: { id: string } }) => x.coach.id === trainerId;
  const notTheirs = (x: { coach: { id: string } }) => !theirs(x);
  /** Queue rows with nobody left to receive them, as `entityType|entityId`. */
  const moot = new Set<string>();

  forgetHomeWork(storage, userId, trainerId);
  storage.removeCachedMyCoach(userId, relationshipId);

  const assigned = storage.getCachedWorkoutsList(userId, "assigned");
  if (assigned?.workouts.some((w) => w.createdBy === trainerId)) {
    storage.cacheWorkoutsList(
      userId,
      "assigned",
      assigned.workouts.filter((w) => w.createdBy !== trainerId),
      assigned.quota,
    );
  }

  const sessions = storage.getCachedMyCoachSessions(userId);
  if (sessions) {
    for (const s of sessions.sessions.filter(theirs)) {
      moot.add(`${MY_SESSION_ANSWER_ENTITY}|${userId}:${s.id}`);
    }
    storage.cacheMyCoachSessions(userId, {
      ...sessions,
      sessions: sessions.sessions.filter(notTheirs),
    });
  }

  const forms = storage.getCachedFormRequests(userId);
  if (forms) {
    storage.cacheFormRequests(userId, {
      ...forms,
      requests: forms.requests.filter(notTheirs),
    });
  }
  const history = storage.getCachedFormHistory(userId);
  if (history) {
    storage.cacheFormHistory(userId, {
      ...history,
      items: history.items.filter(notTheirs),
      paused: history.paused.filter(notTheirs),
    });
  }
  for (const form of storage.getLocalFormStates(userId)) {
    if (form.coachId !== trainerId) continue;
    moot.add(`${FORM_RESPONSE_ENTITY}|${userId}:${form.requestId}`);
    moot.add(`${FORM_DISMISSAL_ENTITY}|${userId}:${form.requestId}`);
    storage.removeLocalFormState(userId, form.requestId);
  }

  const resources = storage.getCachedMyResources(userId);
  if (resources) {
    for (const r of resources.filter(theirs)) {
      moot.add(`${MY_RESOURCE_OPENED_ENTITY}|${userId}:${r.assignmentId}`);
    }
    storage.cacheMyResources(userId, resources.filter(notTheirs));
  }

  const plans = storage.getCachedNutritionPlans(userId);
  if (plans) {
    const gone = new Set(
      plans.fromCoaches.filter(theirs).map((p) => p.plan.id),
    );
    for (const id of gone) {
      moot.add(`${NUTRITION_PLAN_ASSIGNMENT_ENTITY}|${id}`);
      moot.add(`${SHOPPING_LIST_PLAN_ENTITY}|${id}`);
    }
    storage.cacheNutritionPlans(userId, {
      ...plans,
      fromCoaches: plans.fromCoaches.filter(notTheirs),
    });
    const shopping = storage.getCachedPlansShopping(userId);
    if (shopping?.list) {
      storage.cachePlansShopping(userId, {
        ...shopping,
        list: {
          ...shopping.list,
          plans: shopping.list.plans.filter(
            (p) => !p.nutritionPlanId || !gone.has(p.nutritionPlanId),
          ),
        },
      });
    }
  }

  // The thread goes with its messages and anything unsent: the athlete can't
  // open it once coaching ends.
  for (const t of storage.getCachedChatThreads(userId)) {
    if (t.relationshipId === relationshipId) {
      storage.removeChatChannel(userId, t.channelId);
    }
  }

  storage.discardEntries(
    storage
      .getUncompletedMutations()
      .filter(
        (e) =>
          e.status !== "in_flight" && moot.has(`${e.entityType}|${e.entityId}`),
      )
      .map((e) => e.id),
  );
}

/** Their programme and workouts leave the cached Home payload. */
function forgetHomeWork(
  storage: StoragePort,
  userId: string,
  trainerId: string,
): void {
  const home = storage.getCachedHome(userId);
  const coaches = storage.getCachedMyCoaches(userId)?.coaches ?? [];
  const coach = coaches.find((c) => c.trainerId === trainerId);
  if (!home || !coach) return;
  const { programme, rows } = homeWorkFromCoach(
    home,
    coach,
    coaches.filter((c) => c !== coach),
  );
  if (!programme && rows.length === 0) return;
  storage.cacheHome(userId, {
    ...home,
    activeProgramme: programme ? null : home.activeProgramme,
    todaysTraining: home.todaysTraining.filter((r) => !rows.includes(r)),
  });
}

/**
 * 404 to a queued write about something a coach gave the athlete: opening a
 * resource, answering a meal plan or adding it to the shopping list. It went
 * when coaching ended, so there's nothing left to send.
 */
export function isGoneCoachWrite(
  entry: SyncQueueEntry,
  status: number,
): boolean {
  return (
    status === 404 &&
    (entry.entityType === MY_RESOURCE_OPENED_ENTITY ||
      entry.entityType === NUTRITION_PLAN_ASSIGNMENT_ENTITY ||
      entry.entityType === SHOPPING_LIST_PLAN_ENTITY)
  );
}
