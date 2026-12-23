/**
 * The switch for translating what people write to each other (PER-246): chat
 * now, coaching text later. It is separate from `AI_PROVIDER`, and off unless
 * `TRANSLATION_ENABLED` is exactly "1" (`infra/translationFlag.ts`).
 *
 * Translation only ever runs on the Claude API. Without a key it is refused:
 * unlike `activeAiProvider`, nothing here can fall back to Bedrock.
 */
export type TranslationState = "on" | "off" | "no_key";

let warnedMissingKey = false;

export function translationState(
  env: NodeJS.ProcessEnv = process.env,
): TranslationState {
  if (env.TRANSLATION_ENABLED?.trim() !== "1") return "off";
  if (env.ANTHROPIC_API_KEY?.trim()) return "on";
  if (!warnedMissingKey) {
    warnedMissingKey = true;
    console.error(
      "[translation] TRANSLATION_ENABLED is on but ANTHROPIC_API_KEY is empty; nothing will be translated",
    );
  }
  return "no_key";
}

export const translationOn = (env?: NodeJS.ProcessEnv): boolean =>
  translationState(env) === "on";
