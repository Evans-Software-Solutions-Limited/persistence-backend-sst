/**
 * PER-262: the chat and the workout editor together, both real. A coach opens
 * a client's question, changes the workout and comes back to the chat. The
 * client is told once: by the message when it's about a held change, or by the
 * change's own notification.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { Route, Routes } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { ChatProvider, ChatTransportContext } from "../chat/ChatProvider";
import { linkFromAttachment } from "../chat/chatLink";
import { MessagesPage } from "../chat/MessagesPage";
import {
  CLIENT_ROUTES,
  fakeClientWorkoutApi,
  ownVersion,
  saved,
  type FakeClientWorkoutApi,
} from "./clientWorkoutFixtures";
import { calendarForChat, channel, FakeTransport, msg } from "./chatTestKit";
import { withCalendar } from "./calendarFixtures";
import {
  CLIENT_ID,
  currentPath,
  currentState,
  fakeApi,
  renderCoach,
} from "./helpers";
import { fakeLibraryApi } from "./libraryFixtures";

const CHAT = "/coach/messages/coach-rel-1";
const asked = {
  link_kind: "workout",
  item_id: "w-upper-b",
  title: "Upper B",
  exercise_id: "ex-Cable curl",
  exercise_name: "Cable curl",
};
const finished = {
  ...asked,
  from_workout: true,
  session_id: "s-1",
  completed_at: "2026-10-23T18:02:00.000Z",
  minutes: 62,
  sets: 9,
};

function open(
  workouts: FakeClientWorkoutApi = fakeClientWorkoutApi(),
  attachment: Record<string, unknown> = asked,
) {
  const t = new FakeTransport();
  t.server.set("coach-rel-1", [
    msg("q1", CLIENT_ID, 5, {
      text: "Could do with a different curl.",
      attachments: [{ type: "link", link: linkFromAttachment(attachment)! }],
    }),
  ]);
  renderCoach(
    withCalendar(
      <ChatTransportContext.Provider value={() => t}>
        <ChatProvider>
          <Routes>
            <Route path="messages/:channelId?" element={<MessagesPage />} />
            <Route path="*" element={CLIENT_ROUTES} />
          </Routes>
        </ChatProvider>
      </ChatTransportContext.Provider>,
      calendarForChat(),
    ),
    {
      route: CHAT,
      path: "/coach/*",
      api: fakeApi({ chatChannels: vi.fn().mockResolvedValue([channel()]) }),
      library: fakeLibraryApi({
        exercise: vi.fn(async (id: string) => ({
          id,
          name: id.replace("ex-", ""),
        })),
      }),
      clientWorkouts: workouts,
    },
  );
  return { t, workouts };
}

const press = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
const change = async () =>
  fireEvent.click(
    await screen.findByRole("link", { name: "Change this workout" }),
  );
const inDialog = (name: string | RegExp) =>
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name }),
  );
async function swapCurl() {
  await screen.findByRole("button", { name: "Swap Cable curl" });
  press("Swap Cable curl");
  fireEvent.click(
    await within(screen.getByRole("dialog")).findByRole("radio", {
      name: /Incline DB press/,
    }),
  );
  inDialog("Swap exercise");
}
async function save() {
  press("Save");
  await screen.findByRole("dialog", { name: "Who gets this change?" });
  inDialog("Save for Sam");
}
const box = () =>
  screen.findByPlaceholderText<HTMLTextAreaElement>("Message Sam");
async function send(t: FakeTransport) {
  const button = await screen.findByRole("button", { name: "Send" });
  await waitFor(() => expect(button).toHaveProperty("disabled", false));
  fireEvent.click(button);
  await waitFor(() => expect(t.sends).toHaveLength(1));
}
const backInChat = () => waitFor(() => expect(currentPath()).toBe(CHAT));

/**
 * How often the client's phone alerts: once for each change whose push isn't
 * replaced by a message naming it, and once for each message.
 */
function alerts({ t, workouts }: ReturnType<typeof open>) {
  const sent = t.sends.map((s) => s.workoutChangeId);
  const held = [
    ...workouts.save.mock.calls.map((c) => c[2].replyFollows),
    ...workouts.dropVersion.mock.calls.map((c) => c[3]),
  ];
  return (
    held.filter((h) => !(h && sent.includes(saved().changeId))).length +
    sent.length
  );
}

afterEach(() => vi.restoreAllMocks());

it("question, change, save, reply: the client is told once", async () => {
  const o = open();
  await change();
  expect(
    await screen.findByText(/Could do with a different curl\./),
  ).toBeTruthy();
  await swapCurl();
  await save();
  await backInChat();
  await waitFor(async () =>
    expect((await box()).value).toBe(
      "I’ve swapped Cable curl for Incline DB press in Upper B.",
    ),
  );
  expect(screen.getByText("Cable curl is now Incline DB press")).toBeTruthy();
  await waitFor(() => expect(currentState()).toBeNull());
  expect(o.t.sends).toEqual([]);
  await send(o.t);
  expect(o.t.sends[0]).toMatchObject({
    workoutChangeId: "ch-1",
    attachments: [
      {
        item_id: "w-sam-upper-b",
        replaces_id: "w-upper-b",
        general_push: true,
      },
    ],
  });
  expect(alerts(o)).toBe(1);
});

it("from a finished workout: the save goes back to the chat", async () => {
  const o = open(fakeClientWorkoutApi(), finished);
  fireEvent.click(await screen.findByRole("link", { name: "Open Upper B" }));
  await change();
  await swapCurl();
  await save();
  await backInChat();
  await screen.findByText("Cable curl is now Incline DB press");
  await send(o.t);
  expect(o.t.sends[0]).toMatchObject({
    attachments: [{ item_id: "w-sam-upper-b", replaces_id: "w-upper-b" }],
  });
  expect(alerts(o)).toBe(1);
});

it("back to the Library copy: one change to reply about", async () => {
  const o = open(
    fakeClientWorkoutApi({
      open: vi.fn().mockResolvedValue(ownVersion()),
      dropVersion: vi.fn().mockResolvedValue(
        saved({
          version: "library",
          workoutId: "w-upper-b",
          changes: [
            {
              kind: "edited",
              exerciseId: "ex-Bench press",
              name: "Bench press",
              fields: ["reps"],
            },
          ],
        }),
      ),
    }),
  );
  await change();
  await screen.findByRole("button", { name: "Go back to the Library copy" });
  press("Go back to the Library copy");
  await backInChat();
  await screen.findByText("Bench press changed");
  expect((await box()).value).toBe("I’ve changed Upper B.");
  await send(o.t);
  expect(o.t.sends[0]).toMatchObject({
    workoutChangeId: "ch-1",
    attachments: [{ item_id: "w-upper-b" }],
  });
  expect(alerts(o)).toBe(1);
});

it("leaving without saving: nothing changed, nothing started", async () => {
  const o = open();
  await change();
  await swapCurl();
  fireEvent.click(screen.getByRole("link", { name: /Back to chat/ }));
  inDialog("Leave");
  await backInChat();
  expect((await box()).value).toBe("");
  expect(screen.queryByText(/is now/)).toBeNull();
  expect(alerts(o)).toBe(0);
});

it("saved, but the reply is never sent: the change's own alert goes out", async () => {
  const o = open();
  await change();
  await swapCurl();
  await save();
  await backInChat();
  fireEvent.click(
    await screen.findByRole("button", { name: "Remove the workout" }),
  );
  await waitFor(async () => expect((await box()).value).toBe(""));
  expect(o.t.sends).toEqual([]);
  expect(alerts(o)).toBe(1);
});
