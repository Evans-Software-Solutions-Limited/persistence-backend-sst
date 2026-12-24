import { t } from "@persistence/i18n";
import type {
  CoachNoteEntry,
  CoachNoteKind,
} from "@/domain/models/coachClientNotes";
import type { ClientDetailNote } from "@/domain/models/clientDetail";

/**
 * PER-213: the coach's iPhone client Notes tab (C3.8b). One timeline of the
 * coach's private notes, the briefs they sent and their session notes,
 * with All / Private / Briefs chips (the iPhone frame draws these three;
 * session notes show under All). Pure.
 */

export type NoteFilter = "all" | "private" | "brief";

/** The C3.8b chips, in its order. */
export const NOTE_FILTERS: readonly { key: NoteFilter; label: string }[] = [
  {
    key: "all",
    get label() {
      return t("coach:today.all");
    },
  },
  {
    key: "private",
    get label() {
      return t("coach:notesTab.private");
    },
  },
  {
    key: "brief",
    get label() {
      return t("coach:notesTab.briefs");
    },
  },
];

/** Entries per chip ("All 5", "Private 2", "Briefs 2"). */
export function noteCounts(
  entries: readonly CoachNoteEntry[],
): Record<NoteFilter, number> {
  return {
    all: entries.length,
    private: entries.filter((e) => e.kind === "private").length,
    brief: entries.filter((e) => e.kind === "brief").length,
  };
}

/** The entries a chip shows, in the timeline's order. */
export function filterNotes(
  entries: readonly CoachNoteEntry[],
  filter: NoteFilter,
): CoachNoteEntry[] {
  return filter === "all"
    ? entries.slice()
    : entries.filter((e) => e.kind === filter);
}

/** Each entry's pill. */
export const NOTE_PILL: Record<CoachNoteKind, string> = {
  get private() {
    return t("coach:notesTab.private");
  },
  get brief() {
    return t("coach:notesTab.briefSent");
  },
  get session() {
    return t("coach:kinds.session");
  },
};

/**
 * When the timeline can't be read (offline, or a server without the
 * route), the private notes the client aggregate already holds, newest
 * first, so the coach still sees and edits them.
 */
export function privateNotesTimeline(
  notes: readonly ClientDetailNote[],
): CoachNoteEntry[] {
  return notes
    .map((n) => ({
      id: n.id,
      kind: "private" as const,
      at: n.createdAt,
      // The note's content, as the timeline route returns it (the note
      // sheet edits the content).
      text: n.content.trim(),
    }))
    .filter((e) => e.text.length > 0)
    .sort((a, b) => b.at.localeCompare(a.at));
}
