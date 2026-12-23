/** The parts of a stored form question a person reads as words. */
interface QuestionWords {
  prompt: string;
  help?: string;
  options?: string[];
}

/** Every text in a form version's questions. Units ("kg") are left alone. */
export const formTexts = (questions: unknown): string[] =>
  (Array.isArray(questions) ? (questions as QuestionWords[]) : []).flatMap(
    (q) => [q.prompt, ...(q.help ? [q.help] : []), ...(q.options ?? [])],
  );
