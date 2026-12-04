/**
 * PER-213: the coach's notes timeline for one client (C3.8b), as
 * `GET /trainers/me/clients/:clientId/notes-timeline` returns it (PER-218
 * builds the route for the coach web; the phone reads the same one). The
 * backend emits camelCase, so the wire shape is the domain shape.
 */

/** A private note, a brief the coach sent, or a past session's notes. */
export type CoachNoteKind = "private" | "brief" | "session";

export type CoachNoteEntry = {
  /** The note's id for `private` (it opens the note sheet to edit). */
  id: string;
  kind: CoachNoteKind;
  /** ISO time: the note or brief's creation, the session's start. */
  at: string;
  text: string;
};

/** Every entry is the calling coach's own, newest first. */
export type CoachClientNotesTimeline = {
  entries: CoachNoteEntry[];
  asOf: string;
};
