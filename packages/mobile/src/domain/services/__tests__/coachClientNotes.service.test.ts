import type { CoachNoteEntry } from "@/domain/models/coachClientNotes";
import {
  filterNotes,
  NOTE_FILTERS,
  NOTE_PILL,
  noteCounts,
  privateNotesTimeline,
} from "../coachClientNotes.service";

/** PER-213: the coach's iPhone Notes tab (C3.8b). */

const ENTRIES: CoachNoteEntry[] = [
  { id: "n1", kind: "private", at: "2026-10-22T09:00:00Z", text: "Knee" },
  { id: "b1", kind: "brief", at: "2026-10-20T09:00:00Z", text: "Week 6" },
  { id: "s1", kind: "session", at: "2026-10-19T07:00:00Z", text: "Lower A" },
  { id: "n2", kind: "private", at: "2026-08-04T09:00:00Z", text: "07:00" },
  { id: "b2", kind: "brief", at: "2026-10-06T09:00:00Z", text: "Deload" },
];

describe("Notes chips", () => {
  it("are All, Private and Briefs, as the iPhone frame draws them", () => {
    expect(NOTE_FILTERS.map((f) => f.label)).toEqual([
      "All",
      "Private",
      "Briefs",
    ]);
  });

  it("count every entry, the private notes and the briefs", () => {
    expect(noteCounts(ENTRIES)).toEqual({ all: 5, private: 2, brief: 2 });
    expect(noteCounts([])).toEqual({ all: 0, private: 0, brief: 0 });
  });

  it("filter in the timeline's order; All keeps session notes", () => {
    expect(filterNotes(ENTRIES, "all")).toEqual(ENTRIES);
    expect(filterNotes(ENTRIES, "all")).not.toBe(ENTRIES);
    expect(filterNotes(ENTRIES, "private").map((e) => e.id)).toEqual([
      "n1",
      "n2",
    ]);
    expect(filterNotes(ENTRIES, "brief").map((e) => e.id)).toEqual([
      "b1",
      "b2",
    ]);
  });

  it("word each entry's pill", () => {
    expect(NOTE_PILL).toEqual({
      private: "Private",
      brief: "Brief sent",
      session: "Session",
    });
  });
});

describe("privateNotesTimeline", () => {
  it("turns the aggregate's notes into private entries, newest first", () => {
    expect(
      privateNotesTimeline([
        {
          id: "a",
          noteType: "general",
          title: "Old",
          content: " Prefers 07:00 ",
          createdAt: "2026-08-04T09:00:00Z",
        },
        {
          id: "b",
          noteType: "general",
          title: "",
          content: "Left knee",
          createdAt: "2026-10-14T09:00:00Z",
        },
        {
          id: "c",
          noteType: "general",
          title: "",
          content: "  ",
          createdAt: "2026-10-15T09:00:00Z",
        },
      ]),
    ).toEqual([
      {
        id: "b",
        kind: "private",
        at: "2026-10-14T09:00:00Z",
        text: "Left knee",
      },
      {
        id: "a",
        kind: "private",
        at: "2026-08-04T09:00:00Z",
        text: "Prefers 07:00",
      },
    ]);
  });
});
