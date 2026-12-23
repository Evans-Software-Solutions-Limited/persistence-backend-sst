import { CLIENT_PROFILE_LIMITS } from "@persistence/form-limits";
import { t } from "@persistence/i18n";
import { Type } from "@sinclair/typebox";
import { schemaResolver, trimmed, type ServerFieldMap } from "@/lib/form";
import type { ClientProfile, NewProfileInput } from "../api/types";
import type { WhoValues } from "../who/WhoStep";
import { contactOf, joinName, parseContact, splitName } from "./people";

/** Add client · 1 Who: the form ↔ the API's profile fields. Pure. */

export const EMPTY: WhoValues = {
  first: "",
  last: "",
  contact: "",
  goal: "",
  notes: "",
};

export function valuesFrom(p: ClientProfile): WhoValues {
  const { first, last } = splitName(p.displayName);
  return {
    first,
    last,
    contact: contactOf(p),
    goal: p.goal ?? "",
    notes: p.privateNotes ?? "",
  };
}

/**
 * The Who rules (PER-147), checked on trimmed values through react-hook-form.
 * Limits match the API's profile route (`displayName` 1–80, contact email
 * 320, goal 200, notes 4000). The contact is email only: invites go by
 * email. The name is checked as the API sees
 * it, first and last joined, not per box: a saved name reopens with every
 * later word in Last name (`splitName`), which can pass the box's typing
 * limit and must still save. The pattern is `parseContact`'s.
 */
const EMAIL = String.raw`^[^\s@]+@[^\s@]+\.[^\s@]+$`;
export const NAME_MAX = CLIENT_PROFILE_LIMITS.displayNameMax;
// Called when a message is shown, so it is in the language in use then.
export const contactMessage = () => t("webCoachTools:whoForm.email");
export const nameMessage = () =>
  t("webCoachTools:whoForm.nameTooLong", { max: NAME_MAX });
const goalMessage = () => t("webCoachTools:whoForm.goalTooLong");
const notesMessage = () => t("webCoachTools:whoForm.notesTooLong");

export const whoSchema = Type.Object({
  first: Type.String({
    minLength: 1,
    errorMessage: () => t("webCoachTools:whoForm.firstName"),
  }),
  last: Type.String(),
  contact: Type.Union(
    [
      Type.String({ maxLength: 0 }),
      Type.String({
        pattern: EMAIL,
        maxLength: CLIENT_PROFILE_LIMITS.contactEmailMax,
      }),
    ],
    { errorMessage: contactMessage },
  ),
  goal: Type.String({
    maxLength: CLIENT_PROFILE_LIMITS.goalMax,
    errorMessage: goalMessage,
  }),
  notes: Type.String({
    maxLength: CLIENT_PROFILE_LIMITS.privateNotesMax,
    errorMessage: notesMessage,
  }),
});

export const whoResolver = schemaResolver<WhoValues>(whoSchema, {
  prepare: trimmed,
  // The joined name is what the API limits; the message goes on the box
  // that made it too long (Last name when there is one).
  refine: (v: WhoValues) =>
    joinName(v.first, v.last).length > NAME_MAX
      ? { [v.last ? "last" : "first"]: nameMessage() }
      : {},
});

/** Where the API's 422 field errors land on this form. */
export const whoServerFields = (): ServerFieldMap<WhoValues> => ({
  displayName: { field: "first", message: nameMessage() },
  contactEmail: { field: "contact", message: contactMessage() },
  goal: { field: "goal", message: goalMessage() },
  privateNotes: { field: "notes", message: notesMessage() },
});

/**
 * Valid form values (the resolver passed) → the API's profile fields. The
 * form never sends a phone, so one already on a profile is left as it is.
 */
export function toInput(v: WhoValues): NewProfileInput {
  const contact = parseContact(v.contact);
  const blank = (s: string) => (s.trim() ? s.trim() : null);
  return {
    displayName: joinName(v.first, v.last),
    contactEmail: contact.kind === "email" ? contact.value : null,
    goal: blank(v.goal),
    privateNotes: blank(v.notes),
  };
}

/** Only what changed, so an edit never overwrites a field it didn't touch. */
export function changedFields(
  before: ClientProfile,
  after: NewProfileInput,
): Partial<NewProfileInput> {
  const out: Partial<NewProfileInput> = {};
  for (const key of [
    "displayName",
    "contactEmail",
    "goal",
    "privateNotes",
  ] as const) {
    if ((before[key] ?? null) !== (after[key] ?? null)) {
      (out as Record<string, unknown>)[key] = after[key] ?? null;
    }
  }
  return out;
}
