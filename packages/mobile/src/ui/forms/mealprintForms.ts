import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed } from "@/shared/form";
import { MAX_STEER_LENGTH } from "@/domain/models/mealprint";

/**
 * Mealprint forms on react-hook-form (PER-134): the "Anything specific?"
 * steer on N15 (One meal and Whole day) and a meal's swap feedback on N20.
 * Both are optional free text up to the server's 200 characters (`steer`).
 */

export interface MealprintSteerValues {
  steer: string;
}

const steerTooLong = () =>
  t("fuel:mealprint.steerTooLong", { max: MAX_STEER_LENGTH });

export const mealprintSteerSchema = Type.Object({
  steer: Type.String({
    maxLength: MAX_STEER_LENGTH,
    errorMessage: steerTooLong,
  }),
});

export const mealprintSteerResolver = schemaResolver<MealprintSteerValues>(
  mealprintSteerSchema,
  { prepare: trimmed },
);

export interface SwapFeedbackValues {
  feedback: string;
}

export const swapFeedbackSchema = Type.Object({
  feedback: Type.String({
    maxLength: MAX_STEER_LENGTH,
    errorMessage: steerTooLong,
  }),
});

export const swapFeedbackResolver = schemaResolver<SwapFeedbackValues>(
  swapFeedbackSchema,
  { prepare: trimmed },
);
