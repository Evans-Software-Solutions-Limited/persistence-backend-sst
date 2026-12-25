import type { ChatLink, ChatWorkoutChange } from "@/domain/models/chat";
import { fromStreamMessage, toStreamAttachments } from "../chat.service";
import {
  finishedLine,
  isPrivateLink,
  linkFields,
  linkFromAttachment,
  MAX_LINK_CHANGES,
  startedReply,
  workoutLine,
  workoutQuestion,
} from "../chatLink.service";
import { changedWorkoutLink } from "../clientWorkoutReply.service";

const NO_NAMES = () => null;
const base: ChatLink = { kind: "workout", id: "w1", title: "Upper B" };
const about: ChatLink = {
  ...base,
  programme: "Lean bulk",
  exercise: { id: "e1", name: "Cable curl" },
};
const finished: ChatLink = {
  kind: "finished_workout",
  id: "s1",
  title: "Upper B",
  finished: {
    workoutId: "w1",
    completedAt: "2026-10-22T18:00:00.000Z",
    minutes: 52,
    sets: 21,
  },
};
const swapped: ChatWorkoutChange = {
  kind: "swapped",
  from: { id: "e1", name: "Cable curl" },
  to: { id: "e2", name: "Incline DB curl" },
};
const changed: ChatLink = { ...base, changes: [swapped] };
const all: [string, ChatLink][] = [
  ["a question", about],
  ["a whole-workout question", base],
  ["a finished workout", finished],
  [
    "a finished one with no workout",
    {
      ...finished,
      finished: { ...finished.finished!, workoutId: null },
    },
  ],
  ["a changed workout", changed],
];

/**
 * How app 1.3.0, which is live, reads a message: a copy of its
 * `attachmentFrom` and `fromStreamMessage` from before PER-262. Don't update
 * it. If a new link stops passing here, people on 1.3.0 lose it.
 */
function readBy130(raw: Record<string, unknown>) {
  const isRecord = (v: unknown): v is Record<string, unknown> =>
    typeof v === "object" && v !== null && !Array.isArray(v);
  const str = (v: unknown) =>
    typeof v === "string" && v.length > 0 ? v : null;
  const attachmentFrom = (a: unknown) => {
    if (!isRecord(a)) return null;
    if (a.type === "image") {
      const url = str(a.image_url) ?? str(a.asset_url) ?? str(a.thumb_url);
      return url ? { type: "image", url } : null;
    }
    if (a.type === "persistence_link") {
      const id = str(a.item_id);
      const title = str(a.title);
      const kinds = ["meal_plan", "workout", "form"];
      if (
        typeof a.link_kind !== "string" ||
        !kinds.includes(a.link_kind) ||
        !id ||
        !title
      )
        return null;
      return { type: "link", link: { kind: a.link_kind, id, title } };
    }
    return null;
  };
  return {
    text: typeof raw.text === "string" ? raw.text : "",
    attachments: Array.isArray(raw.attachments)
      ? raw.attachments.map(attachmentFrom).filter((a) => a !== null)
      : [],
  };
}

describe("workout links on the wire", () => {
  it.each(all)("%s reads back as it was sent", (_, link) => {
    expect(linkFromAttachment(linkFields(link))).toEqual(link);
  });

  it.each(all)(
    "app 1.3.0 shows %s as text and a plain workout link",
    (_, link) => {
      const raw = JSON.parse(
        JSON.stringify({
          text: "Could do with a different curl.",
          attachments: toStreamAttachments(link, null),
        }),
      );
      expect(readBy130(raw)).toEqual({
        text: "Could do with a different curl.",
        attachments: [
          {
            type: "link",
            link: {
              kind: "workout",
              // A finished workout that came from none has only its own id.
              id: link.finished ? (link.finished.workoutId ?? "s1") : "w1",
              title: "Upper B",
            },
          },
        ],
      });
    },
  );

  it("an edited, translated message keeps its workout", () => {
    const m = fromStreamMessage(
      {
        id: "m",
        user: { id: "u", language: "en" },
        created_at: "2026-10-22T18:00:00Z",
        updated_at: "2026-10-22T19:00:00Z",
        text: "edited",
        attachments: toStreamAttachments(about, null),
        translation: { v: 1, text: "bearbeitet", signature: "x" },
      },
      "c",
    );
    expect(m?.attachments).toEqual([{ type: "link", link: about }]);
  });

  it("asks for a general notification, first in the list, but not for a plain link", () => {
    for (const link of [about, finished, changed]) {
      expect(isPrivateLink(link)).toBe(true);
      expect(toStreamAttachments(link, "https://i")[0]).toMatchObject({
        general_push: true,
      });
    }
    expect(toStreamAttachments(base, "https://i")).toEqual([
      { type: "image", image_url: "https://i" },
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w1",
        title: "Upper B",
      },
    ]);
  });

  it("the change's id never goes in the attachment", () => {
    expect(
      JSON.stringify(linkFields({ ...changed, changeId: "chg-1" })),
    ).not.toContain("chg-1");
  });

  it("a change the server lists nothing for is still private, and still a change", () => {
    const link: ChatLink = { ...base, changes: [] };
    expect(isPrivateLink(link)).toBe(true);
    expect(linkFields(link)).toMatchObject({ general_push: true, changes: [] });
    expect(linkFromAttachment(linkFields(link))).toEqual(link);
    expect(isPrivateLink(base)).toBe(false);
  });

  it("anything new that doesn't read right leaves the plain link", () => {
    const plain = { link_kind: "workout", item_id: "w1", title: "Upper B" };
    expect(
      linkFromAttachment({
        ...plain,
        exercise_id: "e1",
        session_id: "s1",
        completed_at: "never",
        changes: [
          null,
          { kind: "swapped", from_name: "A" },
          { kind: "added" },
          { kind: "later" },
        ],
      }),
    ).toEqual({ ...base, changes: [] });
    expect(linkFromAttachment({ ...plain, link_kind: "video" })).toBeNull();
    expect(linkFromAttachment({ ...plain, item_id: "" })).toBeNull();
    expect(
      linkFromAttachment({ ...plain, link_kind: "form", programme: "x" }),
    ).toEqual({ kind: "form", id: "w1", title: "Upper B" });
  });

  it("lists at most 20 changes", () => {
    const changes = Array.from({ length: 30 }, () => swapped);
    expect(linkFields({ ...base, changes }).changes).toHaveLength(
      MAX_LINK_CHANGES,
    );
  });
});

describe("what a card says", () => {
  it("names the exercise in the reader's language", () => {
    const nameOf = (id: string) => (id === "e1" ? "Kabelcurl" : null);
    expect(workoutLine(about, "coach", nameOf)).toBe(
      "Lean bulk · about Kabelcurl",
    );
    expect(workoutLine(about, "athlete", NO_NAMES)).toBe("About Cable curl");
    expect(workoutLine(changed, "athlete", nameOf)).toBe(
      "Kabelcurl is now Incline DB curl",
    );
  });

  it("whole workouts and finished ones", () => {
    expect(workoutLine(base, "coach", NO_NAMES)).toBeNull();
    expect(
      workoutLine({ ...base, programme: "Lean bulk" }, "coach", NO_NAMES),
    ).toBe("Lean bulk");
    expect(workoutLine(finished, "athlete", NO_NAMES)).toBe(
      "Thu 22 Oct · 52 min · 21 sets",
    );
    expect(
      workoutLine({ ...finished, exercise: about.exercise }, "coach", NO_NAMES),
    ).toBe("Thu 22 Oct · 52 min · about Cable curl");
    expect(
      finishedLine({ ...finished.finished!, minutes: 0, sets: 0 }, true),
    ).toBe("Thu 22 Oct");
  });

  it("every kind of change", () => {
    const e = (name: string) => ({ id: null, name });
    expect(
      workoutLine(
        {
          ...base,
          changes: [
            { kind: "added", exercise: e("Row") },
            { kind: "removed", exercise: e("Dip") },
            { kind: "edited", exercise: e("Press") },
            { kind: "reordered" },
          ],
        },
        "athlete",
        NO_NAMES,
      ),
    ).toBe("Row added · Dip removed · Press changed · New order");
  });

  it("only a question counts as one", () => {
    const m = (link: ChatLink) => ({
      id: "m",
      channelId: "c",
      userId: "u",
      text: "",
      createdAt: "2026-10-22T18:00:00Z",
      attachments: [
        { type: "image" as const, url: "u" },
        { type: "link" as const, link },
      ],
    });
    expect(workoutQuestion(m(about))).toEqual(about);
    expect(workoutQuestion(m(changed))).toBeNull();
    expect(workoutQuestion(m(finished))).toBeNull();
  });
});

describe("the coach's reply after a save", () => {
  it("carries what changed and the change's id", () => {
    expect(
      changedWorkoutLink({
        workoutId: "w1-sam",
        workoutName: "Upper B",
        changeId: "chg-1",
        changes: [
          {
            kind: "swapped",
            from: { exerciseId: "e1", name: "Cable curl" },
            to: { exerciseId: "e2", name: "Incline DB curl" },
          },
          { kind: "added", exerciseId: "e3", name: "Row" },
          { kind: "reordered" },
        ],
      }),
    ).toEqual({
      kind: "workout",
      id: "w1-sam",
      title: "Upper B",
      changeId: "chg-1",
      changes: [
        swapped,
        { kind: "added", exercise: { id: "e3", name: "Row" } },
        { kind: "reordered" },
      ],
    });
  });

  it("says which workout it replaces, when that has another id", () => {
    const saved = { workoutId: "own", workoutName: "Upper B", changes: [] };
    const link = changedWorkoutLink(saved, "lib");
    expect(linkFields(link)).toMatchObject({ replaces_id: "lib" });
    expect(linkFromAttachment(linkFields(link))).toEqual(link);
    expect(changedWorkoutLink(saved, "own").replaces).toBeUndefined();
    expect(changedWorkoutLink(saved).replaces).toBeUndefined();
  });

  it("names the one swap, else says the workout changed", () => {
    expect(startedReply("Upper B", [swapped])).toBe(
      "I’ve swapped Cable curl for Incline DB curl in Upper B.",
    );
    expect(startedReply("Upper B", [swapped, { kind: "reordered" }])).toBe(
      "I’ve changed Upper B.",
    );
  });
});
