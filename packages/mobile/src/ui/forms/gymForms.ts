import { Type } from "@sinclair/typebox";
import type { LoadoutApiError } from "@/domain/ports/api.port";
import { schemaResolver, trimmed } from "@/shared/form";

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
      StringMinLength: "Give this gym a name.",
      StringMaxLength: `Use up to ${GYM_NAME_MAX} characters.`,
    },
  }),
  equipmentTypeIds: Type.Array(Type.String(), {
    minItems: 1,
    errorMessage: "Pick at least one piece of kit.",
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
    return "You already have a gym with that name.";
  if (error.status === 422) return "Check this gym's name.";
  return null;
}
