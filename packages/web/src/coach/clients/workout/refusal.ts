import { t } from "@persistence/i18n";
import { isCoachApiError } from "../../api/coachApi";

/** A refusal the coach can't fix here, in words; null for anything else. */
export function refusal(e: unknown, name: string): string | null {
  if (!isCoachApiError(e)) return null;
  if (e.code === "training_plan_off")
    return t("webCoachTools:clientWorkout.planOff", { name });
  if (e.code === "workout_logging_off")
    return t("webCoachTools:clientWorkout.loggingOff", { name });
  if (e.code === "not_shared")
    return t("webCoach:overview.notShared", { name });
  if (e.code === "not_your_client") return t("webCoach:clientPage.notYours");
  return null;
}

/** Not on the client's plan any more, or not a finished workout of theirs. */
export const isGone = (e: unknown) =>
  isCoachApiError(e) &&
  (e.code === "workout_not_on_plan" || e.code === "workout_session_not_found");

/** Someone changed the workout after it was opened (S5). */
export const isChanged = (e: unknown) =>
  isCoachApiError(e) && e.code === "workout_changed";

/**
 * The workout is as it was, but what the page offered for it no longer is:
 * the client did the next one, say, or the Library copy was deleted.
 */
const OUTDATED = new Set([
  "reach_unavailable",
  "invalid_also_swap",
  "no_own_version",
]);
export const isOutdated = (e: unknown) =>
  isCoachApiError(e) && e.code !== null && OUTDATED.has(e.code);
