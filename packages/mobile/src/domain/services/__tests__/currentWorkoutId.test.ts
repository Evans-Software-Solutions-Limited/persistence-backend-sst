/** PER-262: which version of a chat workout an athlete's card opens. */
import type { ChatLink, ChatMessage } from "@/domain/models/chat";
import { currentWorkoutId } from "../askAboutWorkout.service";

const at = (minute: number) =>
  `2026-12-25T10:${String(minute).padStart(2, "0")}:00Z`;
const link: ChatLink = { kind: "workout", id: "lib", title: "Upper B" };
const reply = (
  id: string,
  replaces: string | undefined,
  minute: number,
  over: Partial<ChatMessage> = {},
): ChatMessage => ({
  id: `r${minute}`,
  channelId: "c",
  userId: "coach",
  text: "",
  createdAt: at(minute),
  attachments: [{ type: "link", link: { ...link, id, replaces, changes: [] } }],
  ...over,
});
const plan = (readAt: string | null, ...rows: [string, string?][]) => ({
  readAt,
  workouts: rows.map(([id, name = "Upper B"]) => ({
    id,
    name,
    programme: null,
  })),
});
const BEFORE = at(11);
const AFTER = at(50);
type Case = [string, ChatMessage[], ReturnType<typeof plan>, string];

describe("currentWorkoutId", () => {
  // The card was sent at 10:10.
  it.each<Case>([
    ["not changed", [], plan(AFTER, ["lib"]), "lib"],
    ["changed with no reply", [], plan(AFTER, ["own"]), "own"],
    ["no longer in the plan", [], plan(AFTER, ["x", "Lower A"]), "lib"],
    ["two of that name, neither known", [], plan(AFTER, ["a"], ["b"]), "lib"],
    [
      "a reply newer than the plan",
      [reply("own", "lib", 20)],
      plan(BEFORE, ["lib"]),
      "own",
    ],
    [
      "next time only, with the old one still there for later",
      [reply("once", "lib", 20)],
      plan(AFTER, ["once"], ["lib"]),
      "once",
    ],
    [
      "that one done since",
      [reply("once", "lib", 20)],
      plan(AFTER, ["lib"]),
      "lib",
    ],
    [
      "one change after another, whatever order they load in",
      [reply("own", "once", 30), reply("once", "lib", 20)],
      plan(BEFORE),
      "own",
    ],
    [
      "back to the Library copy, then changed again",
      [reply("own", "lib", 20), reply("lib", "own", 30)],
      plan(BEFORE),
      "lib",
    ],
    [
      "a reply about another workout of the same name",
      [reply("other-own", "other", 20)],
      plan(AFTER, ["other-own"], ["lib"]),
      "lib",
    ],
    [
      "a reply from before they asked",
      [reply("own", "lib", 5)],
      plan(null, ["lib"]),
      "lib",
    ],
    [
      "someone else's message",
      [reply("own", "lib", 20, { userId: "me" })],
      plan(null, ["lib"]),
      "lib",
    ],
  ])("%s", (_, messages, p, id) => {
    expect(currentWorkoutId({ link, at: at(10) }, "coach", messages, p)).toBe(
      id,
    );
  });
});
