import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed } from "@/shared/form";
import type { SharingAreas } from "@/domain/models/sharingAreas";

/**
 * The athlete's invite flow as react-hook-forms (PER-147): entering a code
 * (Join) and the C11j consent tick (Accept). The server decides whether a
 * code works; its refusals land on the code field with the screen's copy.
 */

export interface InviteCodeValues {
  code: string;
}

export const inviteCodeSchema = Type.Object({
  code: Type.String({
    minLength: 1,
    maxLength: 6,
    errorMessage: () => t("coach:forms.code"),
  }),
});

export const inviteCodeResolver = schemaResolver<InviteCodeValues>(
  inviteCodeSchema,
  { prepare: trimmed },
);

/** PER-212: the six area rows, each a plain tick. */
export const sharingAreasSchema = Type.Object({
  workouts: Type.Boolean(),
  food: Type.Boolean(),
  body: Type.Boolean(),
  habits: Type.Boolean(),
  photos: Type.Boolean(),
  sleep: Type.Boolean(),
});

/**
 * C11j: the per-area rows (PER-212) and the explicit "I agree" tick, which
 * stays alongside them and is never pre-ticked (UK GDPR Art 9(2)(a); brief
 * rule 3). Accept needs the tick; any mix of areas, even none, is allowed.
 */
export interface InviteConsentValues {
  agreed: boolean;
  areas: SharingAreas;
}

export const inviteConsentSchema = Type.Object({
  agreed: Type.Literal(true, {
    errorMessage: () => t("coach:forms.consent"),
  }),
  areas: sharingAreasSchema,
});

export const inviteConsentResolver =
  schemaResolver<InviteConsentValues>(inviteConsentSchema);

/** PER-212: the Coach tab's "<coach> can see" rows, saved together. */
export interface CoachSharingValues {
  areas: SharingAreas;
}

export const coachSharingSchema = Type.Object({ areas: sharingAreasSchema });

export const coachSharingResolver =
  schemaResolver<CoachSharingValues>(coachSharingSchema);
