/** File → how many fixed colours it still has. */
export type Counts = Readonly<Record<string, number>>;

/** File → how many colours are right in both modes, and why. */
export type SameInBoth = Readonly<
  Record<string, { count: number; why: string }>
>;

export type Lists = {
  /** What each list says now, by the list's file name. */
  now: Readonly<Record<string, Counts>>;
  /** What they said before this change; null when there were none. */
  before: Readonly<Record<string, Counts>> | null;
  /** What the source has. */
  found: Counts;
  /** Files whose colours are right in both modes. */
  sameInBoth: SameInBoth;
  sameInBothBefore: SameInBoth | null;
  /** What a file was called before this change; undefined when it's new. */
  nameBefore: (file: string) => string | undefined;
};

/**
 * New path to old path, from `git diff --find-renames --name-status`. Git only
 * calls it a rename when the old file has gone, so no two files share an old one.
 */
export function renamesIn(nameStatus: string): ReadonlyMap<string, string> {
  const renames = new Map<string, string>();
  for (const line of nameStatus.split("\n")) {
    const [status, from, to] = line.split("\t");
    if (status?.startsWith("R") && from && to) renames.set(to, from);
  }
  return renames;
}

/** same-in-both.json with its renamed files under their new names. */
export function renamed(
  list: SameInBoth,
  renames: ReadonlyMap<string, string>,
): SameInBoth {
  const nameNow = new Map([...renames].map(([to, from]) => [from, to]));
  return Object.fromEntries(
    Object.entries(list).map(([file, why]) => [nameNow.get(file) ?? file, why]),
  );
}

/**
 * A list brought down to what's left. A renamed file stays on its list under
 * its new name; a file that isn't on one never joins.
 */
export function lowered(
  list: Counts,
  found: Counts,
  renames: ReadonlyMap<string, string>,
): Counts {
  const nameNow = new Map([...renames].map(([to, from]) => [from, to]));
  return Object.fromEntries(
    Object.entries(list)
      .map(([file, n]) => {
        const now = nameNow.get(file) ?? file;
        return [now, Math.min(n, found[now] ?? 0)] as const;
      })
      .filter(([, n]) => n > 0),
  );
}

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
  const files = new Set([
    ...listed.keys(),
    ...Object.keys(lists.found),
    ...Object.keys(lists.sameInBoth),
  ]);
  for (const file of [...files].sort()) {
    const allowed = listed.get(file) ?? 0;
    const found = lists.found[file] ?? 0;
    const same = lists.sameInBoth[file];
    if (same) {
      if (allowed)
        problems.push(`${file} is in same-in-both.json: take it off the list.`);
      if (found !== same.count)
        problems.push(
          `${file} has ${found}, and ${same.count} in same-in-both.json.`,
        );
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
    for (const [file, n] of listed) {
      const was = before.get(lists.nameBefore(file) ?? file) ?? 0;
      if (n > was)
        problems.push(
          `${file} went from ${was} to ${n} on the list. The lists only get shorter.`,
        );
    }
  }
  if (lists.sameInBothBefore)
    for (const [file, { count }] of Object.entries(lists.sameInBoth)) {
      const nameBefore = lists.nameBefore(file);
      const before = lists.sameInBothBefore[nameBefore ?? file];
      if (before && count > before.count)
        problems.push(
          `${file} went from ${before.count} to ${count} in same-in-both.json. It can only go down.`,
        );
      if (!before && nameBefore !== undefined)
        problems.push(
          `${file} can't join same-in-both.json: only a new file can.`,
        );
    }
  return problems;
}
