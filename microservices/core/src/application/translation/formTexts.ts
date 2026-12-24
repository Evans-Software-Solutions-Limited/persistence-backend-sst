/** The parts of a stored form question a person reads as words. */
interface QuestionWords {
  prompt: string;
  help?: string;
  options?: string[];
}

/** The parts of a stored form question that say how it was answered. */
interface AnsweredQuestion {
  id: string;
  type: string;
}

/**
 * What the client typed themselves, by question id: text answers, and the
 * details after a "Yes". Ticks, numbers, photos and the coach's own choices are
 * not here, so they are never sent for translation.
 */
export function typedAnswers(
  questions: unknown,
  answers: unknown,
): Record<string, string> {
  const given = (answers ?? {}) as Record<string, unknown>;
  const typed: Record<string, string> = {};
  for (const { id, type } of Array.isArray(questions)
    ? (questions as AnsweredQuestion[])
    : []) {
    const answer = given[id];
    const text =
      type === "short_text" || type === "long_text"
        ? answer
        : type === "yes_no"
          ? (answer as { details?: unknown } | null | undefined)?.details
          : null;
    if (typeof text === "string" && text) typed[id] = text;
  }
  return typed;
}

/** Every text in a form version's questions. Units ("kg") are left alone. */
export const formTexts = (questions: unknown): string[] =>
  (Array.isArray(questions) ? (questions as QuestionWords[]) : []).flatMap(
    (q) => [q.prompt, ...(q.help ? [q.help] : []), ...(q.options ?? [])],
  );
