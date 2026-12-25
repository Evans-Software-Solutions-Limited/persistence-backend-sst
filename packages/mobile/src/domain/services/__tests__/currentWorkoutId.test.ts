/** PER-262: which version of a chat workout an athlete's card opens. */
import type { ChatLink, ChatMessage } from "@/domain/models/chat";
import { currentWorkoutId } from "../askAboutWorkout.service";

const asked: ChatLink = { kind: "workout", id: "lib", title: "Upper B" };
const reply = (id: string, minute: number, over: Partial<ChatLink> = {}) =>
  ({
    id: `r${minute}`,
    channelId: "c",
    userId: "coach",
    text: "",
    createdAt: `2026-12-25T10:${minute}:00Z`,
    attachments: [
      { type: "link", link: { ...asked, id, changes: [], ...over } },
    ],
  }) as ChatMessage;
const plan = (readAt: string | null, ...rows: [string, string][]) => ({
  readAt,
  workouts: rows.map(([id, name]) => ({ id, name, programme: null })),
});
const BEFORE = "2026-12-25T09:00:00Z";
const AFTER = "2026-12-25T11:00:00Z";

describe("currentWorkoutId", () => {
  it.each([
    ["still in the plan", [], plan(AFTER, ["lib", "Upper B"]), "lib"],
    ["swapped for their own copy", [], plan(AFTER, ["own", "Upper B"]), "own"],
    ["no longer in the plan", [], plan(AFTER, ["x", "Lower A"]), "lib"],
    ["the newest reply", [reply("b", 20), reply("a", 10)], plan(BEFORE), "b"],
    [
      "a reply newer than the plan",
      [reply("own", 10)],
      plan(BEFORE, ["lib", "Upper B"]),
      "own",
    ],
    [
      "back to the Library copy after the reply",
      [reply("own", 10)],
      plan(AFTER, ["lib", "Upper B"]),
      "lib",
    ],
    [
      "a reply about another workout",
      [reply("x", 10, { title: "Lower A" })],
      plan(null, ["lib", "Upper B"]),
      "lib",
    ],
    [
      "a workout sent without a change",
      [reply("x", 10, { changes: undefined })],
      plan(null, ["lib", "Upper B"]),
      "lib",
    ],
  ])("%s", (_, messages, p, id) => {
    expect(currentWorkoutId(asked, "coach", messages, p)).toBe(id);
  });
});
