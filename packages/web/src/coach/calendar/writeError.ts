import { t } from "@persistence/i18n";
import type { UseFormReturn } from "react-hook-form";
import { applyServerErrors } from "@/lib/form";
import { isCoachApiError } from "../api/coachApi";
import {
  SCHEDULE_MESSAGE_FIELDS,
  scheduleServerFields,
  type ScheduleValues,
} from "./scheduleForm";

/** Refusals from the sessions routes (#568) that aren't about one field. */
const REFUSALS = {
  not_your_client: "webCoach:schedule.notYourClient",
  revision_conflict: "webCoach:schedule.conflict",
  session_cancelled: "webCoach:schedule.isCancelled",
  session_not_found: "webCoach:schedule.notFound",
} as const;

/** What the sheet says when a write is refused; null when a field says it. */
export function writeError(
  e: unknown,
  form: Pick<UseFormReturn<ScheduleValues>, "setError">,
): string | null {
  if (!isCoachApiError(e)) return t("webCoach:schedule.saveFailed");
  if (e.offline) {
    return t("webCoach:schedule.offline");
  }
  if (e.code === "workout_not_found") {
    form.setError("workoutId", {
      type: "server",
      message: t("webCoach:schedule.workoutGone"),
    });
    return null;
  }
  if (e.code && Object.hasOwn(REFUSALS, e.code)) {
    return t(REFUSALS[e.code as keyof typeof REFUSALS]);
  }
  if (
    applyServerErrors(e, form.setError, scheduleServerFields(), {
      fieldsInMessage: SCHEDULE_MESSAGE_FIELDS,
    })
  ) {
    return null;
  }
  return e.message || t("webCoach:schedule.saveFailed");
}
