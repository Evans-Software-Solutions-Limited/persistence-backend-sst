/** File → how many fixed colours it still has. */
export type Counts = Readonly<Record<string, number>>;

export type Lists = {
  /** What each list says now, by the list's file name. */
  now: Readonly<Record<string, Counts>>;
  /** What they said before this change; null when there were none. */
  before: Readonly<Record<string, Counts>> | null;
  /** What the source has. */
  found: Counts;
  /** File → why it looks the same in both modes. */
  sameInBoth: Readonly<Record<string, string>>;
  sameInBothBefore: Readonly<Record<string, string>> | null;
  /** Whether a file was there before this change. */
  wasThere: (file: string) => boolean;
};

const total = (lists: Readonly<Record<string, Counts>>) => {
  const counts = new Map<string, number>();
  for (const list of Object.values(lists))
    for (const [file, n] of Object.entries(list))
      counts.set(file, (counts.get(file) ?? 0) + n);
  return counts;
};

/** What's wrong, in words; empty when the lists are right and no longer. */
export function listProblems(lists: Lists): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const list of Object.values(lists.now))
    for (const file of Object.keys(list)) {
      if (seen.has(file)) problems.push(`${file} is listed twice.`);
      seen.add(file);
    }

  const listed = total(lists.now);
  const files = new Set([...listed.keys(), ...Object.keys(lists.found)]);
  for (const file of [...files].sort()) {
    const allowed = listed.get(file) ?? 0;
    const found = lists.found[file] ?? 0;
    if (file in lists.sameInBoth) {
      if (allowed)
        problems.push(`${file} is in same-in-both.json: take it off the list.`);
    } else if (found > allowed)
      problems.push(
        `${file} has ${found} fixed ${found === 1 ? "colour" : "colours"}, and ${allowed || "none"} allowed.`,
      );
    else if (found < allowed)
      problems.push(
        `${file} is down to ${found}: change its ${allowed} on the list.`,
      );
  }

  if (lists.before) {
    const before = total(lists.before);
    for (const [file, n] of listed)
      if (n > (before.get(file) ?? 0))
        problems.push(
          `${file} went from ${before.get(file) ?? 0} to ${n} on the list. The lists only get shorter.`,
        );
  }
  if (lists.sameInBothBefore)
    for (const file of Object.keys(lists.sameInBoth))
      if (!(file in lists.sameInBothBefore) && lists.wasThere(file))
        problems.push(
          `${file} can't join same-in-both.json: only a new file can.`,
        );
  return problems;
}
