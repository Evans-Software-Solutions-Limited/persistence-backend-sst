import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed } from "@/lib/form";

/**
 * Edit profile on the web (C9a, PER-217). The coach's profile holds a name
 * and an avatar; there's no stored bio or specialties, and the web has no
 * avatar upload, so the form edits the name. Sent to `PATCH /profile`, the
 * endpoint the app's Edit Profile screen uses.
 */
export interface ProfileValues {
  fullName: string;
}

export const NAME_MAX = 100;

export const profileSchema = Type.Object({
  fullName: Type.String({
    minLength: 1,
    maxLength: NAME_MAX,
    errorMessage: {
      StringMinLength: "Add your name. Clients see it.",
      StringMaxLength: `Keep your name under ${NAME_MAX} characters.`,
    },
  }),
});

export const profileResolver = schemaResolver<ProfileValues>(profileSchema, {
  prepare: trimmed,
});
