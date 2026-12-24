/**
 * PER-246: whether people's messages are translated. Off by default, and
 * separate from `AI_PROVIDER` and from the language switch.
 *
 * Production is always off, whatever the variable says: it is switched on here,
 * in code, once the privacy document on PER-104 is signed. Elsewhere set the
 * `TRANSLATION_ENABLED` GitHub variable to `true`. A typo fails the deploy.
 */
export function translationEnvironment(
  stage: string,
  value: string | undefined,
): { TRANSLATION_ENABLED: "" | "1" } {
  switch ((value ?? "").trim().toLowerCase()) {
    case "":
    case "false":
    case "0":
    case "off":
      return { TRANSLATION_ENABLED: "" };
    case "true":
    case "1":
    case "on":
      return { TRANSLATION_ENABLED: stage === "production" ? "" : "1" };
    default:
      throw new Error("TRANSLATION_ENABLED must be true/false, 1/0, or on/off");
  }
}
