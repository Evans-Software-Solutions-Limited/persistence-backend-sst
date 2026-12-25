/**
 * Whether an answer may carry an internal error's own words: a stack, SQL, or
 * what a driver or provider said. Only on a stage we know isn't production; a
 * missing stage hides them. `infra/stage.ts` gives every function its stage.
 */
export function showsErrorDetails(): boolean {
  const stage = process.env.SST_STAGE?.trim();
  return Boolean(stage) && stage !== "production";
}

/** `text`, and after it what went wrong inside, where that may be shown. */
export const withErrorDetail = (text: string, detail: string): string =>
  showsErrorDetails() ? `${text}: ${detail}` : text;
