/** The coach behind a brief. Very old ones don't say, and aren't translated. */
export function briefAuthor(n: { type: string; data: unknown }): string | null {
  const id = (n.data as { trainerId?: unknown } | null)?.trainerId;
  return n.type === "coach_brief" && typeof id === "string" ? id : null;
}
