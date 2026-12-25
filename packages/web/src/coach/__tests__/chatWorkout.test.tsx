/** PER-262 (C13j, C13k): a client asks about a workout, the coach changes it. */
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  linkFields,
  linkFromAttachment,
  MAX_LINK_CHANGES,
  changedWorkoutLink,
  startedReply,
  workoutLine,
  type ChatLink,
} from "../chat/chatLink";
import {
  fromStreamMessage,
  leaveDraft,
  previewOf,
  toStreamAttachments,
} from "../chat/chatModel";
import {
  openedWith,
  savedChangeState,
  type SavedWorkoutChange,
} from "../clients/workout/openClientWorkout";
import { channel, ME, msg, setup } from "./chatTestKit";
import { CLIENT_ID, currentPath, currentState, setOnline } from "./helpers";

const NO_NAMES = () => null;
/** What the phone sends for "about Cable curl". */
const asked = {
  type: "persistence_link",
  link_kind: "workout",
  item_id: "w1",
  title: "Upper B",
  programme: "Lean bulk",
  exercise_id: "e1",
  exercise_name: "Kabelcurl",
  general_push: true,
};
const finished = {
  type: "persistence_link",
  link_kind: "workout",
  item_id: "w1",
  title: "Upper B",
  session_id: "s1",
  from_workout: true,
  completed_at: "2026-10-22T18:00:00.000Z",
  minutes: 52,
  sets: 21,
  general_push: true,
};
const link = (raw: Record<string, unknown>) => {
  const l = linkFromAttachment(raw);
  if (!l) throw new Error("not a link");
  return { type: "link" as const, link: l };
};
const question = (text = "Could do with a different curl.") =>
  msg("q1", CLIENT_ID, 5, { text, attachments: [link(asked)] });

const saved: SavedWorkoutChange = {
  changeId: "chg-1",
  clientId: CLIENT_ID,
  workoutId: "w1-sam",
  workoutName: "Upper B",
  scope: "client",
  changes: [
    {
      kind: "swapped",
      from: { exerciseId: "e1", name: "Cable curl" },
      to: { exerciseId: "e2", name: "Incline DB curl" },
    },
  ],
  clientsChanged: 1,
};
const box = () =>
  screen.getByPlaceholderText<HTMLTextAreaElement>("Message Sam");

beforeEach(() => setOnline(true));
afterEach(() => {
  setOnline(true);
  vi.restoreAllMocks();
});

describe("a client's question about a workout (C13j)", () => {
  it("shows the workout in the coach's language, and opens the editor with the client's words", async () => {
    setup({ messages: [question()], exercises: { e1: "Cable curl" } });
    expect(
      await screen.findByText("Lean bulk · about Cable curl"),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Change this workout" }));
    expect(currentPath()).toBe(
      `/coach/clients/${CLIENT_ID}/training/workouts/w1`,
    );
    expect(openedWith(currentState())).toEqual({
      ask: {
        from: "message",
        text: "Could do with a different curl.",
        at: question().createdAt,
        exercise: { id: "e1", name: "Cable curl" },
      },
      returnTo: "/coach/messages/coach-rel-1?opened=w1",
      workoutName: "Upper B",
    });
    // Never in the address, which ends up in history and logs.
    expect(currentPath()).not.toContain("curl");
  });

  it("offers replies that fit it, and the inbox says which workout", async () => {
    const { t } = setup({ messages: [question()] });
    fireEvent.click(
      await screen.findByRole("button", { name: "Good question" }),
    );
    expect(box().value).toBe("Good question");
    expect(
      screen.getByRole("button", { name: "I’ll take a look" }),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send a workout" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Send a resource" })).toBeNull();
    expect(t.sends).toEqual([]);
    expect(previewOf(question("why?"), ME)).toBe("Upper B: why?");
  });

  it("asks before a draft is lost", async () => {
    setup({ messages: [question()] });
    const change = await screen.findByRole("link", {
      name: "Change this workout",
    });
    fireEvent.change(box(), { target: { value: "half a thought" } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(change);
    expect(confirm).toHaveBeenCalledWith(leaveDraft());
    expect(currentPath()).toBe("/coach/messages/coach-rel-1");
  });

  it("a finished workout opens itself, with no Change button here", async () => {
    setup({
      messages: [
        msg("f1", CLIENT_ID, 5, {
          text: "Tough one",
          attachments: [link(finished)],
        }),
      ],
    });
    expect(
      await screen.findByText("Thu 22 Oct · 52 min · 21 sets"),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Change this workout" }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("link", { name: "Open Upper B" }));
    expect(currentPath()).toBe(
      `/coach/clients/${CLIENT_ID}/training/sessions/s1`,
    );
    expect(openedWith(currentState()).ask).toMatchObject({ text: "Tough one" });
  });

  it("no way in once coaching has ended", async () => {
    setup({
      channels: [channel({ state: "frozen" })],
      messages: [
        question(),
        msg("f1", CLIENT_ID, 6, { attachments: [link(finished)] }),
      ],
    });
    await screen.findByText(/about Kabelcurl/);
    expect(
      screen.queryByRole("link", { name: "Change this workout" }),
    ).toBeNull();
    expect(screen.queryByRole("link", { name: "Open Upper B" })).toBeNull();
  });
});

describe("after a save (C13k)", () => {
  it("attaches the change and starts a reply; only Send sends it, once, with the change's id", async () => {
    const { t } = setup({
      messages: [question()],
      state: savedChangeState(saved),
    });
    await screen.findByText("Cable curl is now Incline DB curl");
    expect(box().value).toBe(
      "I’ve swapped Cable curl for Incline DB curl in Upper B.",
    );
    // Used once: a reload must not start it again.
    await waitFor(() => expect(currentState()).toBeNull());
    expect(screen.queryByRole("button", { name: "Good question" })).toBeNull();
    expect(t.sends).toEqual([]);
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toHaveProperty("disabled", false));
    fireEvent.click(send);
    await waitFor(() => expect(t.sends).toHaveLength(1));
    expect(t.sends[0]).toMatchObject({
      text: "I’ve swapped Cable curl for Incline DB curl in Upper B.",
      workoutChangeId: "chg-1",
      attachments: [
        {
          type: "persistence_link",
          link_kind: "workout",
          item_id: "w1-sam",
          title: "Upper B",
          changes: [
            {
              kind: "swapped",
              from_id: "e1",
              from_name: "Cable curl",
              to_id: "e2",
              to_name: "Incline DB curl",
            },
          ],
          general_push: true,
        },
      ],
    });
    expect(box().value).toBe("");
  });

  it("a reply never sent tells the server nothing, then or later, so the client still gets the held alert", async () => {
    const first = setup({
      messages: [question()],
      state: savedChangeState(saved),
    });
    await screen.findByText("Cable curl is now Incline DB curl");
    first.view.unmount();
    expect(first.t.sends).toEqual([]);

    const later = setup({ messages: [question()] });
    await screen.findByText(/about Kabelcurl/);
    expect(screen.queryByText(/is now/)).toBeNull();
    expect(box().value).toBe("");
    fireEvent.change(box(), { target: { value: "See you Friday" } });
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toHaveProperty("disabled", false));
    fireEvent.click(send);
    await waitFor(() => expect(later.t.sends).toHaveLength(1));
    expect(later.t.sends[0]).not.toHaveProperty("workoutChangeId");
  });

  it("taking the workout off takes our words with it, but not the coach's own", async () => {
    const first = setup({
      messages: [question()],
      state: savedChangeState(saved),
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Remove the workout" }),
    );
    await waitFor(() => expect(box().value).toBe(""));
    first.view.unmount();

    const { t } = setup({
      messages: [question()],
      state: savedChangeState(saved),
    });
    const remove = await screen.findByRole("button", {
      name: "Remove the workout",
    });
    fireEvent.change(box(), { target: { value: "Try it on Friday" } });
    fireEvent.click(remove);
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toHaveProperty("disabled", false));
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(t.sends).toHaveLength(1));
    expect(t.sends[0]).toMatchObject({
      text: "Try it on Friday",
      attachments: [],
    });
    expect(t.sends[0]).not.toHaveProperty("workoutChangeId");
  });

  it("a change with nothing listed is still private, and tied to its save", async () => {
    const { t } = setup({
      messages: [question()],
      state: savedChangeState({ ...saved, changes: [] }),
    });
    await waitFor(() => expect(box().value).toBe("I’ve changed Upper B."));
    const send = screen.getByRole("button", { name: "Send" });
    await waitFor(() => expect(send).toHaveProperty("disabled", false));
    fireEvent.click(send);
    await waitFor(() => expect(t.sends).toHaveLength(1));
    expect(t.sends[0]).toMatchObject({
      workoutChangeId: "chg-1",
      attachments: [{ general_push: true, changes: [] }],
    });
  });

  it("another client's change, or an ended thread, starts nothing", async () => {
    const other = setup({
      messages: [question()],
      state: savedChangeState({ ...saved, clientId: "someone-else" }),
    });
    await screen.findByText(/about Kabelcurl/);
    expect(box().value).toBe("");
    other.view.unmount();
    setup({
      channels: [channel({ state: "frozen" })],
      messages: [question()],
      state: savedChangeState(saved),
    });
    await screen.findByText(/about Kabelcurl/);
    expect(screen.queryByText(/is now/)).toBeNull();
  });

  it("Enter sends, Shift+Enter and an unfinished word don't", async () => {
    const { t } = setup();
    await screen.findByText("Of course.");
    fireEvent.change(box(), { target: { value: "Hi" } });
    fireEvent.keyDown(box(), { key: "Enter", shiftKey: true });
    fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
    await act(async () => {});
    expect(t.sends).toEqual([]);
    fireEvent.keyDown(box(), { key: "Enter" });
    await waitFor(() => expect(t.sends).toHaveLength(1));
  });
});

describe("workout links on the wire", () => {
  it("keeps a plain Send a workout exactly as it was", () => {
    expect(
      toStreamAttachments({ kind: "workout", id: "w", title: "W" }, null),
    ).toEqual([
      {
        type: "persistence_link",
        link_kind: "workout",
        item_id: "w",
        title: "W",
      },
    ]);
  });

  it("round-trips every kind of change, with and without ids", () => {
    const changes: ChatLink["changes"] = [
      {
        kind: "swapped",
        from: { id: "a", name: "A" },
        to: { id: null, name: "B" },
      },
      { kind: "added", exercise: { id: "c", name: "C" } },
      { kind: "removed", exercise: { id: null, name: "D" } },
      { kind: "edited", exercise: { id: "e", name: "E" } },
      { kind: "reordered" },
    ];
    const back = linkFromAttachment(
      linkFields({ kind: "workout", id: "w", title: "W", changes }),
    )!;
    expect(back.changes).toEqual(changes);
    expect(workoutLine(back, (id) => (id === "c" ? "Cee" : null))).toBe(
      "A is now B · Cee added · D removed · E changed · New order",
    );
    const many = Array.from({ length: 30 }, () => changes[4]!);
    expect(
      linkFields({ kind: "workout", id: "w", title: "W", changes: many })
        .changes,
    ).toHaveLength(MAX_LINK_CHANGES);
  });

  it("a change goes ahead of a photo, where the push template looks", () => {
    const link: ChatLink = {
      kind: "workout",
      id: "w",
      title: "W",
      changes: [{ kind: "reordered" }],
    };
    expect(toStreamAttachments(link, "https://i")[0]).toMatchObject({
      general_push: true,
    });
  });

  it("anything new that doesn't read right leaves the plain link", () => {
    const plain = { link_kind: "workout", item_id: "w", title: "W" };
    expect(
      linkFromAttachment({
        ...plain,
        exercise_id: "e",
        session_id: "s",
        completed_at: "never",
        changes: [
          null,
          { kind: "swapped", from_name: "A" },
          { kind: "added" },
          { kind: "later" },
        ],
      }),
    ).toEqual({ kind: "workout", id: "w", title: "W", changes: [] });
    expect(linkFromAttachment({ ...plain, link_kind: "video" })).toBeNull();
    expect(linkFromAttachment({ ...plain, title: "" })).toBeNull();
  });

  it("survives an edit and a translation: they carry the same attachments", () => {
    const m = fromStreamMessage({
      id: "x",
      user: { id: CLIENT_ID },
      created_at: "2026-10-22T18:00:00Z",
      updated_at: "2026-10-22T19:00:00Z",
      message_text_updated_at: "2026-10-22T19:00:00Z",
      text: "edited",
      attachments: [asked],
      translation: { signature: "s" },
    });
    expect(m?.attachments).toEqual([link(asked)]);
  });

  it("says what's there and no more", () => {
    const line = (raw: Record<string, unknown>) =>
      workoutLine(linkFromAttachment(raw)!, NO_NAMES);
    expect(line({ ...asked, programme: undefined })).toBe("About Kabelcurl");
    expect(line({ ...asked, exercise_id: undefined })).toBe("Lean bulk");
    expect(line({ ...finished, minutes: 0, sets: 1 })).toBe(
      "Thu 22 Oct · 1 set",
    );
    expect(line({ ...finished, exercise_id: "e", exercise_name: "Row" })).toBe(
      "Thu 22 Oct · 52 min · about Row",
    );
  });

  it("every kind of change keeps its exercise's id, for the client's language", () => {
    const row = { exerciseId: "e3", name: "Row" };
    const link = changedWorkoutLink({
      ...saved,
      changes: [
        { kind: "added", ...row },
        { kind: "removed", ...row },
        { kind: "edited", ...row },
        { kind: "reordered" },
      ],
    });
    const exercise = { id: "e3", name: "Row" };
    expect(link.changes).toEqual([
      { kind: "added", exercise },
      { kind: "removed", exercise },
      { kind: "edited", exercise },
      { kind: "reordered" },
    ]);
  });

  it("a change that isn't one swap gets the general reply, in the coach's language", async () => {
    const more = {
      ...saved,
      changes: [...saved.changes, { kind: "reordered" as const }],
    };
    expect(startedReply(changedWorkoutLink(more))).toBe(
      "I’ve changed Upper B.",
    );
    await loadLanguage("de");
    setCurrentLanguage("de");
    try {
      expect(startedReply(changedWorkoutLink(saved))).toBe(
        "Ich habe Cable curl in Upper B durch Incline DB curl ersetzt.",
      );
    } finally {
      setCurrentLanguage("en");
    }
  });
});
