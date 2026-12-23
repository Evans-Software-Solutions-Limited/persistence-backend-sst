import { currentLanguage, t } from "@persistence/i18n";

/** The parts of the `reference` text that are named by the server. */
export type ReferenceKind =
  | "muscleGroup"
  | "equipment"
  | "goal"
  | "goalDescription";

/**
 * A name the server sends in English ("Hip Flexors", "Cable Machine"), in the
 * language on screen (PER-246). Translate it when it is shown and keep the
 * English: it is also how rows are matched. A name with no translation, and
 * every name in English, comes back as it was.
 *
 * A goal's description is looked up by the goal's name:
 * `referenceName("goalDescription", goal.name, goal.description)`.
 */
export function referenceName(
  kind: ReferenceKind,
  name: string,
  english: string = name,
): string {
  if (currentLanguage() === "en") return english;
  const key = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
  return key === ""
    ? english
    : t(`reference:${kind}.${key}` as "reference:muscleGroup.chest", {
        defaultValue: english,
      });
}
