import { t } from "@persistence/i18n";
import { isCoachApiError } from "../../api/coachApi";

/** A refusal the coach can't fix here, in words; null for anything else. */
export function refusal(e: unknown, name: string): string | null {
  if (!isCoachApiError(e) || e.status !== 403) return null;
  if (e.code === "training_plan_off")
    return t("webCoachTools:clientWorkout.planOff", { name });
  if (e.code === "workout_logging_off")
    return t("webCoachTools:clientWorkout.loggingOff", { name });
  if (e.code === "not_shared")
    return t("webCoach:overview.notShared", { name });
  return t("webCoach:clientPage.notYours");
}

/** Not on the client's plan any more, or not a finished workout of theirs. */
export const isGone = (e: unknown) => isCoachApiError(e) && e.status === 404;
