import { Type } from "@sinclair/typebox";
import type { LoadoutApiError } from "@/domain/ports/api.port";
import { schemaResolver, trimmed } from "@/shared/form";
import { t } from "@persistence/i18n";

/**
 * New gym and Edit gym as one react-hook-form (PER-247, canvas GY5 and GY6).
 * The limits are `POST /saved-gyms`' own; the kit must not be empty, because
 * a gym with nothing in it leaves every loaded exercise without a swap.
 */
export interface GymFormValues {
  name: string;
  equipmentTypeIds: string[];
}

export const GYM_NAME_MAX = 120;

export const gymSchema = Type.Object({
  name: Type.String({
    minLength: 1,
    maxLength: GYM_NAME_MAX,
    errorMessage: {
      StringMinLength: () => t("account:gym.form.name"),
      StringMaxLength: () =>
        t("account:gym.form.nameMax", { max: GYM_NAME_MAX }),
    },
  }),
  equipmentTypeIds: Type.Array(Type.String(), {
    minItems: 1,
    errorMessage: () => t("account:gym.form.equipment"),
  }),
});

export const gymResolver = schemaResolver<GymFormValues>(gymSchema, {
  prepare: trimmed,
});

/**
 * Where a refused save goes. A taken name (409) and a failed check (422; the
 * kit's ids come from our own list, so it is the name) belong to the name
 * field, which stays as typed. Null means it is about the save as a whole.
 */
export function gymNameError(error: LoadoutApiError): string | null {
  if (error.loadoutCode === "SAVED_GYM_NAME_TAKEN")
    return t("account:gym.form.nameTaken");
  if (error.status === 422) return t("account:gym.form.nameCheck");
  return null;
}
