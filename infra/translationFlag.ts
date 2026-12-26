/**
 * PER-246: whether people's messages are translated. Separate from
 * `AI_PROVIDER` and from the language switch.
 *
 * The `TRANSLATION_ENABLED` variable decides on every stage. Unset is off here;
 * the staging and production deploys default it to `true`. A typo fails the
 * deploy.
 */
export function translationEnvironment(value: string | undefined): {
  TRANSLATION_ENABLED: "" | "1";
} {
  switch ((value ?? "").trim().toLowerCase()) {
    case "":
    case "false":
    case "0":
    case "off":
      return { TRANSLATION_ENABLED: "" };
    case "true":
    case "1":
    case "on":
      return { TRANSLATION_ENABLED: "1" };
    default:
      throw new Error("TRANSLATION_ENABLED must be true/false, 1/0, or on/off");
  }
}
