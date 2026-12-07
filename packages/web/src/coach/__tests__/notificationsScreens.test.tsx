import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { saveSession } from "../api/coachAuth";
import CoachApp from "../CoachApp";
import { NotificationsContainer } from "../notifications/NotificationsContainer";
import { NotificationSettingsContainer } from "../notifications/NotificationSettingsContainer";
import { TodayContainer } from "../notifications/TodayContainer";
import { CoachLayout } from "../shell/CoachLayout";
import { placeFor } from "../shell/places";
import {
  ROSTER,
  apiError,
  currentPath,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import {
  NOW,
  SAM,
  TOM,
  fakeNotificationsApi,
  feedPage,
  notificationSettings,
  todayItem,
  todayPayload,
} from "./notificationsFixtures";

/** Real focus moves, so `document.activeElement` follows (round 3, #578). */
const focusOn = (el: HTMLElement) => act(() => el.focus());
const blurOff = (el: HTMLElement) => act(() => el.blur());

/** The C6b/C10e dropdowns (PER-201): a button and a listbox. */
const CHANNEL_TEXT: Record<string, string> = {
  push: "Notification",
  email: "Email",
  both: "Notification and email",
  off: "Off",
};
const dropdown = (target: string | HTMLElement) =>
  typeof target === "string" ? screen.getByLabelText(target) : target;
/** Open a dropdown and choose the option named `text`. */
function pickOption(target: string | HTMLElement, text: string) {
  fireEvent.click(dropdown(target));
  fireEvent.click(screen.getByRole("option", { name: text }));
}
function pickChannel(target: string | HTMLElement, channel: string) {
  pickOption(target, CHANNEL_TEXT[channel]!);
}
/** A channel dropdown's value, as the API's code. */
function channelOf(label: string): string {
  const text = dropdown(label).textContent;
  return Object.keys(CHANNEL_TEXT).find((k) => CHANNEL_TEXT[k] === text)!;
}

beforeEach(() => {
  localStorage.clear();
  setOnline(true);
});
afterEach(() => setOnline(true));

// ─── Notifications (C10e) ────────────────────────────────────────────────────

function renderFeed(notifications = fakeNotificationsApi()) {
  return renderCoach(<NotificationsContainer now={() => NOW} />, {
    route: "/coach/notifications",
    path: "/coach/notifications",
    api: fakeApi(),
    notifications,
  });
}

const withFeed = (over = {}) =>
  fakeNotificationsApi({
    feed: vi.fn().mockResolvedValue(feedPage()),
    ...over,
  });

describe("NotificationsContainer", () => {
  it("groups by client, newest first; quiet clients collapse", async () => {
    renderFeed(withFeed());
    const sam = await screen.findByRole("region", { name: "Sam Patel" });
    expect(within(sam).getByText("2 new")).toBeTruthy();
    expect(within(sam).getByText("Weekly check-in done")).toBeTruthy();
    expect(
      within(sam).getByText(/rated 4\/5 · “Bench felt heavy”/),
    ).toBeTruthy();
    expect(
      within(sam).getByRole("link", { name: "Review" }).getAttribute("href"),
    ).toBe(`/coach/clients/${SAM.id}/check-ins`);
    expect(
      within(sam)
        .getByRole("link", { name: "Open client" })
        .getAttribute("href"),
    ).toBe(`/coach/clients/${SAM.id}`);
    const tom = screen.getByRole("region", { name: "Tom Reid" });
    expect(within(tom).getByText("1 new · 1 outstanding")).toBeTruthy();
    expect(within(tom).getByText("Outstanding")).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Lena Ortiz" })).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Show 1 client with nothing new" }),
    );
    const lena = screen.getByRole("region", { name: "Lena Ortiz" });
    expect(within(lena).getByText("Nothing new")).toBeTruthy();
    expect(within(lena).queryByRole("button", { name: /Mark/ })).toBeNull();
  });

  it("filters by type and client, and lists the latest", async () => {
    renderFeed(withFeed());
    const types = await screen.findByRole("group", { name: "Type" });
    expect(
      within(types).getByRole("button", { name: /All/ }).textContent,
    ).toContain("3");
    fireEvent.click(within(types).getByRole("button", { name: /Workouts/ }));
    expect(screen.queryByText("Weekly check-in done")).toBeNull();
    expect(screen.getByText("Upper B done")).toBeTruthy();
    fireEvent.click(within(types).getByRole("button", { name: /^All/ }));
    pickOption("Client", TOM.name);
    expect(screen.queryByRole("region", { name: "Sam Patel" })).toBeNull();
    expect(screen.getByRole("region", { name: "Tom Reid" })).toBeTruthy();
    pickOption("Client", "All clients");
    fireEvent.click(screen.getByRole("button", { name: "Latest" }));
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByText("Invite code expired")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "By client" }));
    expect(screen.getByRole("region", { name: "Sam Patel" })).toBeTruthy();
  });

  it("marks one client read, then everything", async () => {
    const n = withFeed();
    renderFeed(n);
    fireEvent.click(
      await screen.findByRole("button", { name: "Mark Sam Patel read" }),
    );
    await waitFor(() =>
      expect(n.markRead).toHaveBeenCalledWith(["e-1", "e-2"]),
    );
    await waitFor(() =>
      expect(screen.queryByRole("region", { name: "Sam Patel" })).toBeNull(),
    );
    expect(
      screen.getByRole("button", { name: "Show 2 clients with nothing new" }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    // Only the unread events on screen, never `{all: true}` (Inspector Brad, #578).
    await waitFor(() => expect(n.markRead).toHaveBeenLastCalledWith(["e-3"]));
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Mark all read",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    );
  });

  it("read marks that fail say so", async () => {
    const n = withFeed({
      markRead: vi
        .fn()
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(500, null)),
    });
    renderFeed(n);
    fireEvent.click(
      await screen.findByRole("button", { name: "Mark all read" }),
    );
    expect(await screen.findByText(/You're offline/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark Tom Reid read" }));
    expect(
      await screen.findByText("We couldn't mark those read."),
    ).toBeTruthy();
  });

  it("an empty feed, and load errors", async () => {
    renderFeed();
    expect(await screen.findByText("No notifications")).toBeTruthy();
  });

  it("load errors offer a retry", async () => {
    const feed = vi
      .fn()
      .mockRejectedValueOnce(apiError(0, null, true))
      .mockRejectedValueOnce(apiError(500, null));
    renderFeed(fakeNotificationsApi({ feed }));
    expect(
      await screen.findByText(
        "You're offline. Connect to load your notifications.",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("We couldn't load your notifications."),
    ).toBeTruthy();
  });

  // PER-217: settings live under You now; the header has Mark all read only.
  it("has no Notification settings button (settings are under You)", async () => {
    renderFeed(withFeed());
    expect(
      await screen.findByRole("button", { name: "Mark all read" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("link", { name: "Notification settings" }),
    ).toBeNull();
  });
});

// ─── Settings (C6b) ──────────────────────────────────────────────────────────

function renderSettings(notifications = fakeNotificationsApi()) {
  return renderCoach(<NotificationSettingsContainer />, {
    route: "/coach/you/notifications",
    path: "/coach/you/notifications",
    api: fakeApi(),
    notifications,
  });
}

describe("NotificationSettingsContainer", () => {
  it("one dropdown per event, without email while it's unavailable", async () => {
    renderSettings();
    const workout = await screen.findByLabelText("Workout completed");
    expect(channelOf("Workout completed")).toBe("off");
    expect(workout.className).toContain("muted");
    expect(workout.getAttribute("aria-haspopup")).toBe("listbox");
    fireEvent.click(workout);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Notification",
      "Off",
    ]);
    expect(
      screen.getByRole("option", { name: "Off" }).getAttribute("aria-selected"),
    ).toBe("true");
    expect(screen.queryByText(/Emails still arrive/)).toBeNull();
    expect(screen.getByText("In your time zone (Europe/London).")).toBeTruthy();
    expect(screen.queryByLabelText("Session booked")).toBeNull();
  });

  it("lists the C6b events in the canvas's order (PER-201)", async () => {
    renderSettings();
    await screen.findByLabelText("Check-in submitted");
    const labels = [...document.querySelectorAll(".nt-setlabel")]
      .map((l) => l.textContent)
      .filter((t) => t !== "Use quiet hours");
    expect(labels).toEqual([
      "Check-in submitted",
      "Check-in overdue",
      "Workout completed",
      "Workout missed",
      "New record",
      "Progress photos added",
      "Message",
      "Form completed",
      "Meal plan not opened for 3 days",
      "Habit streak broken",
      "Client joined or left",
      "Seat limit reached",
    ]);
    expect(screen.queryByText("Behind on training")).toBeNull();
    expect(screen.queryByText("Invite code expired")).toBeNull();
    expect(screen.queryByText("Programme ending")).toBeNull();
    expect(screen.getByText("You · settings")).toBeTruthy();
    // The stored email channel shows, even while email is unavailable.
    expect(channelOf("Seat limit reached")).toBe("email");
  });

  it("leaves out a row whose kinds the server doesn't know", async () => {
    const s = notificationSettings();
    const defaults = { ...s.defaults } as Record<string, string>;
    delete defaults.habit_streak_broken;
    delete defaults.client_left;
    renderSettings(
      fakeNotificationsApi({
        settings: vi.fn().mockResolvedValue({ ...s, defaults }),
      }),
    );
    await screen.findByLabelText("Check-in submitted");
    expect(screen.queryByText("Habit streak broken")).toBeNull();
    // "Client joined or left" stays, for the kind the server knows.
    expect(screen.getByText("Client joined or left")).toBeTruthy();
  });

  it("Client joined or left saves both kinds", async () => {
    const putSettings = vi
      .fn()
      .mockResolvedValue(notificationSettings({ revision: 3 }));
    renderSettings(
      fakeNotificationsApi({
        settings: vi
          .fn()
          .mockResolvedValue(notificationSettings({ emailAvailable: true })),
        putSettings,
      }),
    );
    pickChannel(await screen.findByLabelText("Client joined or left"), "both");
    await waitFor(() =>
      expect(putSettings).toHaveBeenCalledWith({
        channels: { client_accepted: "both", client_left: "both" },
        expectedRevision: 2,
      }),
    );
  });

  it("shows email choices when the server offers them", async () => {
    renderSettings(
      fakeNotificationsApi({
        settings: vi
          .fn()
          .mockResolvedValue(notificationSettings({ emailAvailable: true })),
      }),
    );
    fireEvent.click(await screen.findByLabelText("New record"));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual([
      "Notification",
      "Email",
      "Notification and email",
      "Off",
    ]);
    expect(screen.getByText(/Emails still arrive/)).toBeTruthy();
  });

  it("saves a channel with the revision", async () => {
    const saved = notificationSettings({
      revision: 3,
      channels: {
        ...notificationSettings().channels,
        workout_completed: "push",
      },
    });
    const n = fakeNotificationsApi({
      putSettings: vi.fn().mockResolvedValue(saved),
    });
    renderSettings(n);
    pickChannel(await screen.findByLabelText("Workout completed"), "push");
    await waitFor(() =>
      expect(n.putSettings).toHaveBeenCalledWith({
        channels: { workout_completed: "push" },
        expectedRevision: 2,
      }),
    );
    await waitFor(() => expect(channelOf("Workout completed")).toBe("push"));
  });

  it("turning quiet hours on sends the suggested window", async () => {
    const n = fakeNotificationsApi({
      putSettings: vi.fn().mockResolvedValue(
        notificationSettings({
          revision: 3,
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
    });
    renderSettings(n);
    fireEvent.click(
      await screen.findByRole("switch", { name: "Use quiet hours" }),
    );
    await waitFor(() =>
      expect(n.putSettings).toHaveBeenCalledWith({
        quietHours: { enabled: true, from: "21:00", until: "07:00" },
        expectedRevision: 2,
      }),
    );
    expect(
      ((await screen.findByLabelText("From")) as HTMLInputElement).value,
    ).toBe("21:00");
  });

  it("the same start and end is refused before anything is sent", async () => {
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
    });
    renderSettings(n);
    const until = await screen.findByLabelText("Until");
    focusOn(until);
    fireEvent.change(until, { target: { value: "21:00" } });
    blurOff(until);
    expect(
      await screen.findByText("Start and end need to be different times."),
    ).toBeTruthy();
    expect(n.putSettings).not.toHaveBeenCalled();
  });

  it("turning quiet hours off saves", async () => {
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "22:00", until: "06:00" },
        }),
      ),
      putSettings: vi.fn().mockResolvedValue(notificationSettings()),
    });
    renderSettings(n);
    fireEvent.click(
      await screen.findByRole("switch", { name: "Use quiet hours" }),
    );
    await waitFor(() =>
      expect(n.putSettings).toHaveBeenCalledWith({
        quietHours: { enabled: false, from: "22:00", until: "06:00" },
        expectedRevision: 2,
      }),
    );
  });

  it("a 409 loads the server's copy and says so", async () => {
    const current = notificationSettings({
      revision: 5,
      channels: { ...notificationSettings().channels, record_hit: "off" },
    });
    const n = fakeNotificationsApi({
      putSettings: vi
        .fn()
        .mockRejectedValue(
          apiError(409, { code: "revision_conflict", current }),
        ),
    });
    renderSettings(n);
    pickChannel(await screen.findByLabelText("Workout completed"), "push");
    expect(
      await screen.findByText(
        "Updated on another device. You're seeing the latest.",
      ),
    ).toBeTruthy();
    expect(channelOf("New record")).toBe("off");
  });

  it("a server 400 about quiet hours lands on the field", async () => {
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi.fn().mockRejectedValue(
        apiError(400, {
          code: "invalid_settings",
          message: "quiet hours from and until must differ",
        }),
      ),
    });
    renderSettings(n);
    const from = await screen.findByLabelText("From");
    focusOn(from);
    fireEvent.change(from, { target: { value: "22:00" } });
    blurOff(from);
    expect(
      await screen.findByText("Start and end need to be different times."),
    ).toBeTruthy();
  });

  it("other save failures show a banner", async () => {
    const n = fakeNotificationsApi({
      putSettings: vi
        .fn()
        .mockRejectedValueOnce(apiError(0, null, true))
        .mockRejectedValueOnce(apiError(500, null)),
    });
    renderSettings(n);
    pickChannel(await screen.findByLabelText("New record"), "off");
    expect(
      await screen.findByText(
        "You're offline. Settings change when you're back online.",
      ),
    ).toBeTruthy();
    pickChannel("New record", "off");
    expect(
      await screen.findByText("We couldn't save that change."),
    ).toBeTruthy();
  });

  it("load errors offer a retry, and offline says so", async () => {
    const settings = vi
      .fn()
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValue(notificationSettings());
    renderSettings(fakeNotificationsApi({ settings }));
    expect(
      await screen.findByText("We couldn't load your notification settings."),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByLabelText("New record")).toBeTruthy();
    setOnline(false);
    expect(
      await screen.findByText(/Offline · showing your settings/),
    ).toBeTruthy();
  });
});

// ─── Shell ───────────────────────────────────────────────────────────────────

describe("rail", () => {
  it("knows which place a path is in", () => {
    expect(placeFor("/coach/today")).toBe("today");
    expect(placeFor("/coach/notifications")).toBe("notifications");
    // PER-217: notification settings sit under You.
    expect(placeFor("/coach/you")).toBe("you");
    expect(placeFor("/coach/you/notifications")).toBe("you");
    expect(placeFor("/coach/library/forms")).toBe("library");
    expect(placeFor("/coach/messages/abc")).toBe("messages");
    expect(placeFor("/coach/clients")).toBe("clients");
  });

  it("links Today and Notifications with their counts", async () => {
    saveSession({
      accessToken: "a.eyJleHAiOjk5OTk5OTk5OTl9.s",
      refreshToken: null,
      expiresAt: 9_999_999_999,
      email: "e@x.co",
    });
    renderCoach(<CoachLayout />, {
      route: "/coach/today",
      path: "/coach/today",
      api: fakeApi(),
      notifications: fakeNotificationsApi({
        today: vi.fn().mockResolvedValue(todayPayload()),
        feed: vi.fn().mockResolvedValue(feedPage()),
      }),
    });
    const nav = await screen.findByRole("navigation", { name: "Main" });
    const today = within(nav).getByRole("link", { name: /Today/ });
    expect(today.getAttribute("aria-current")).toBe("page");
    await waitFor(() => expect(today.textContent).toContain("3"));
    const notes = within(nav).getByRole("link", { name: /Notifications/ });
    await waitFor(() => expect(notes.textContent).toContain("3 unread"));
    fireEvent.click(notes);
    await waitFor(() => expect(currentPath()).toBe("/coach/notifications"));
  });
});

// ─── Offline with data on screen ─────────────────────────────────────────────

describe("offline with data already loaded", () => {
  it("Notifications keeps the list and says it's offline", async () => {
    const feed = vi
      .fn()
      .mockResolvedValueOnce(feedPage())
      .mockRejectedValue(apiError(0, null, true));
    const { queryClient } = renderFeed(fakeNotificationsApi({ feed }));
    expect(
      await screen.findByRole("region", { name: "Sam Patel" }),
    ).toBeTruthy();
    await queryClient.refetchQueries();
    expect(
      await screen.findByText(/Offline · showing notifications as of/),
    ).toBeTruthy();
    expect(
      (
        screen.getByRole("button", {
          name: "Mark all read",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("Today keeps the queue and says it's offline", async () => {
    const today = vi
      .fn()
      .mockResolvedValueOnce(todayPayload())
      .mockRejectedValue(apiError(0, null, true));
    const { queryClient } = renderCoach(<TodayContainer now={() => NOW} />, {
      route: "/coach/today",
      path: "/coach/today",
      api: fakeApi(),
      notifications: fakeNotificationsApi({ today }),
    });
    expect(await screen.findByRole("list", { name: "Queue" })).toBeTruthy();
    await queryClient.refetchQueries();
    expect(
      await screen.findByText(/Offline · showing Today as of/),
    ).toBeTruthy();
  });

  it("settings that can't load offline say so", async () => {
    setOnline(false);
    renderSettings(
      fakeNotificationsApi({
        settings: vi.fn().mockRejectedValue(apiError(0, null, true)),
      }),
    );
    expect(
      await screen.findByText(
        "You're offline. Settings load when you're back online.",
      ),
    ).toBeTruthy();
  });

  it("a 409 without the server's copy reloads the settings", async () => {
    const settings = vi
      .fn()
      .mockResolvedValueOnce(notificationSettings())
      .mockResolvedValue(notificationSettings({ revision: 9 }));
    const n = fakeNotificationsApi({
      settings,
      putSettings: vi
        .fn()
        .mockRejectedValue(apiError(409, { code: "revision_conflict" })),
    });
    renderSettings(n);
    pickChannel(await screen.findByLabelText("New record"), "off");
    expect(
      await screen.findByText(
        "Updated on another device. You're seeing the latest.",
      ),
    ).toBeTruthy();
    await waitFor(() => expect(settings).toHaveBeenCalledTimes(2));
  });
});

describe("Today on the real clock", () => {
  it("leaves Active clients out when the roster can't load", async () => {
    renderCoach(<TodayContainer />, {
      route: "/coach/today",
      path: "/coach/today",
      api: fakeApi({ roster: vi.fn().mockRejectedValue(apiError(500, null)) }),
      notifications: fakeNotificationsApi({
        today: vi.fn().mockResolvedValue(todayPayload()),
      }),
    });
    expect(await screen.findByText("Need you")).toBeTruthy();
    expect(screen.queryByText("Active clients")).toBeNull();
  });
});

// ─── Inspector Brad, #578 ────────────────────────────────────────────────────

describe("Inspector Brad #578", () => {
  it("typing a time saves once, with the final value, when the field is left", async () => {
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi.fn().mockResolvedValue(
        notificationSettings({
          revision: 3,
          quietHours: { enabled: true, from: "21:30", until: "07:00" },
        }),
      ),
    });
    renderSettings(n);
    const from = (await screen.findByLabelText("From")) as HTMLInputElement;
    focusOn(from);
    fireEvent.change(from, { target: { value: "02:00" } });
    fireEvent.change(from, { target: { value: "21:00" } });
    fireEvent.change(from, { target: { value: "21:30" } });
    expect(n.putSettings).not.toHaveBeenCalled();
    expect(from.disabled).toBe(false);
    expect(from.value).toBe("21:30");
    blurOff(from);
    await waitFor(() => expect(n.putSettings).toHaveBeenCalledTimes(1));
    expect(n.putSettings).toHaveBeenCalledWith({
      quietHours: { enabled: true, from: "21:30", until: "07:00" },
      expectedRevision: 2,
    });
    // Leaving the field again with nothing changed saves nothing.
    blurOff(from);
    await waitFor(() => expect(from.value).toBe("21:30"));
    expect(n.putSettings).toHaveBeenCalledTimes(1);
  });

  it("a time field stays editable while a save is in flight", async () => {
    let finish: (v: unknown) => void = () => undefined;
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi.fn(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      ),
    });
    renderSettings(n);
    pickChannel(await screen.findByLabelText("New record"), "off");
    await waitFor(() => expect(n.putSettings).toHaveBeenCalledTimes(1));
    const until = screen.getByLabelText("Until") as HTMLInputElement;
    expect(until.disabled).toBe(false);
    focusOn(until);
    fireEvent.change(until, { target: { value: "06:30" } });
    expect(
      (screen.getByLabelText("New record") as HTMLButtonElement).disabled,
    ).toBe(false);
    await act(async () => finish(notificationSettings({ revision: 3 })));
    // The time typed during the save is still there.
    expect(until.value).toBe("06:30");
  });

  it("two quick changes save in turn with the returned revision, no conflict", async () => {
    const putSettings = vi
      .fn()
      .mockResolvedValueOnce(notificationSettings({ revision: 3 }))
      .mockResolvedValueOnce(notificationSettings({ revision: 4 }));
    renderSettings(fakeNotificationsApi({ putSettings }));
    const record = await screen.findByLabelText("New record");
    const workout = screen.getByLabelText("Workout completed");
    pickChannel(record, "off");
    pickChannel(workout, "push");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[0]![0].expectedRevision).toBe(2);
    expect(putSettings.mock.calls[1]![0].expectedRevision).toBe(3);
    expect(screen.queryByText(/Updated on another device/)).toBeNull();
  });

  it("Mark all read falls back to all: true when unread events aren't all loaded", async () => {
    const n = fakeNotificationsApi({
      feed: vi.fn().mockResolvedValue(
        feedPage({
          data: feedPage().data.map((e) => ({
            ...e,
            readAt: NOW.toISOString(),
          })),
          // Newer events past this page are still unread on the server.
          unreadCount: 4,
        }),
      ),
    });
    renderCoach(<NotificationsContainer />, {
      route: "/coach/notifications",
      path: "/coach/notifications",
      api: fakeApi(),
      notifications: n,
    });
    fireEvent.click(
      await screen.findByRole("button", { name: "Mark all read" }),
    );
    // Older unread events past the 200 loaded could never be cleared by ids.
    await waitFor(() => expect(n.markRead).toHaveBeenCalledWith("all"));
    await waitFor(() =>
      expect(
        (
          screen.getByRole("button", {
            name: "Mark all read",
          }) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    );
  });

  it("after a save, a newer copy from another device replaces the form; leaving a field unchanged sends nothing", async () => {
    const mine = notificationSettings({
      revision: 3,
      quietHours: { enabled: true, from: "21:30", until: "07:00" },
    });
    const theirs = notificationSettings({
      revision: 4,
      quietHours: { enabled: true, from: "22:00", until: "06:00" },
    });
    const settings = vi
      .fn()
      .mockResolvedValueOnce(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      )
      .mockResolvedValue(theirs);
    const n = fakeNotificationsApi({
      settings,
      putSettings: vi.fn().mockResolvedValue(mine),
    });
    const { queryClient } = renderSettings(n);
    const from = (await screen.findByLabelText("From")) as HTMLInputElement;
    focusOn(from);
    fireEvent.change(from, { target: { value: "21:30" } });
    blurOff(from);
    await waitFor(() => expect(n.putSettings).toHaveBeenCalledTimes(1));
    // Another device changes both times; a refetch (e.g. on focus) brings it.
    await queryClient.refetchQueries();
    await waitFor(() => expect(from.value).toBe("22:00"));
    const until = screen.getByLabelText("Until") as HTMLInputElement;
    expect(until.value).toBe("06:00");
    // Tabbing through both fields without changing them sends nothing.
    focusOn(from);
    blurOff(from);
    focusOn(until);
    blurOff(until);
    await waitFor(() => expect(until.value).toBe("06:00"));
    expect(n.putSettings).toHaveBeenCalledTimes(1);
  });

  it("a channel change saves even with a bad quiet-hours time on screen", async () => {
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi
        .fn()
        .mockResolvedValue(notificationSettings({ revision: 3 })),
    });
    renderSettings(n);
    const until = await screen.findByLabelText("Until");
    focusOn(until);
    fireEvent.change(until, { target: { value: "21:00" } });
    blurOff(until);
    expect(
      await screen.findByText("Start and end need to be different times."),
    ).toBeTruthy();
    pickChannel("New record", "off");
    await waitFor(() =>
      expect(n.putSettings).toHaveBeenCalledWith({
        channels: { record_hit: "off" },
        expectedRevision: 2,
      }),
    );
  });

  it("a focused time field that unmounts follows the server again", async () => {
    const on = notificationSettings({
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
    });
    const settings = vi
      .fn()
      .mockResolvedValueOnce(on)
      // Another device turns quiet hours off, then on with new times.
      .mockResolvedValueOnce(
        notificationSettings({
          revision: 3,
          quietHours: { enabled: false, from: "21:00", until: "07:00" },
        }),
      )
      .mockResolvedValue(
        notificationSettings({
          revision: 4,
          quietHours: { enabled: true, from: "22:30", until: "06:00" },
        }),
      );
    const { queryClient } = renderSettings(fakeNotificationsApi({ settings }));
    const from = await screen.findByLabelText("From");
    focusOn(from);
    fireEvent.change(from, { target: { value: "20:00" } });
    await queryClient.refetchQueries();
    await waitFor(() => expect(screen.queryByLabelText("From")).toBeNull());
    await queryClient.refetchQueries();
    expect(
      ((await screen.findByLabelText("From")) as HTMLInputElement).value,
    ).toBe("22:30");
  });

  it("a failed save leaves the time being typed in the other field alone", async () => {
    let fail: (e: unknown) => void = () => undefined;
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi.fn(
        () =>
          new Promise((_, reject) => {
            fail = reject;
          }),
      ),
    });
    renderSettings(n);
    const from = await screen.findByLabelText("From");
    focusOn(from);
    fireEvent.change(from, { target: { value: "22:00" } });
    blurOff(from);
    await waitFor(() => expect(n.putSettings).toHaveBeenCalledTimes(1));
    const until = screen.getByLabelText("Until") as HTMLInputElement;
    focusOn(until);
    fireEvent.change(until, { target: { value: "06:15" } });
    await act(async () => fail(apiError(500, null)));
    expect(
      await screen.findByText("We couldn't save that change."),
    ).toBeTruthy();
    expect(until.value).toBe("06:15");
    expect((screen.getByLabelText("From") as HTMLInputElement).value).toBe(
      "21:00",
    );
  });

  it("a 409 while typing keeps the typed time and shows the server's other values", async () => {
    const current = notificationSettings({
      revision: 7,
      channels: { ...notificationSettings().channels, record_hit: "off" },
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
    });
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi
        .fn()
        .mockRejectedValue(
          apiError(409, { code: "revision_conflict", current }),
        ),
    });
    renderSettings(n);
    const until = (await screen.findByLabelText("Until")) as HTMLInputElement;
    focusOn(until);
    fireEvent.change(until, { target: { value: "05:45" } });
    pickChannel("Workout completed", "push");
    expect(await screen.findByText(/Updated on another device/)).toBeTruthy();
    expect(channelOf("New record")).toBe("off");
    expect(until.value).toBe("05:45");
  });

  it("a refused time gives way to the server's value, without a stale error", async () => {
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi.fn().mockResolvedValue(
        notificationSettings({
          revision: 3,
          channels: { ...notificationSettings().channels, record_hit: "off" },
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
    });
    renderSettings(n);
    const until = (await screen.findByLabelText("Until")) as HTMLInputElement;
    focusOn(until);
    fireEvent.change(until, { target: { value: "21:00" } });
    blurOff(until);
    expect(
      await screen.findByText("Start and end need to be different times."),
    ).toBeTruthy();
    pickChannel("New record", "off");
    await waitFor(() => expect(until.value).toBe("07:00"));
    expect(
      screen.queryByText("Start and end need to be different times."),
    ).toBeNull();
    expect(until.getAttribute("aria-invalid")).toBeNull();
  });

  it("a click on the toggle right after editing a time registers, and both save in order", async () => {
    const saves: Array<(v: unknown) => void> = [];
    const n = fakeNotificationsApi({
      settings: vi.fn().mockResolvedValue(
        notificationSettings({
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
      putSettings: vi.fn(
        () =>
          new Promise((resolve) => {
            saves.push(resolve);
          }),
      ),
    });
    renderSettings(n);
    const from = await screen.findByLabelText("From");
    focusOn(from);
    fireEvent.change(from, { target: { value: "21:30" } });
    const toggle = screen.getByRole("switch", { name: "Use quiet hours" });
    // Mousedown on the toggle blurs the time field and starts its save.
    blurOff(from);
    await waitFor(() => expect(n.putSettings).toHaveBeenCalledTimes(1));
    expect((toggle as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(toggle);
    await act(async () =>
      saves[0]!(
        notificationSettings({
          revision: 3,
          quietHours: { enabled: true, from: "21:30", until: "07:00" },
        }),
      ),
    );
    await waitFor(() => expect(n.putSettings).toHaveBeenCalledTimes(2));
    expect(n.putSettings.mock.calls[0]![0]).toEqual({
      quietHours: { enabled: true, from: "21:30", until: "07:00" },
      expectedRevision: 2,
    });
    expect(n.putSettings.mock.calls[1]![0]).toEqual({
      quietHours: { enabled: false, from: "21:30", until: "07:00" },
      expectedRevision: 3,
    });
    await act(async () =>
      saves[1]!(
        notificationSettings({
          revision: 4,
          quietHours: { enabled: false, from: "21:30", until: "07:00" },
        }),
      ),
    );
    await waitFor(() =>
      expect(
        screen
          .getByRole("switch", { name: "Use quiet hours" })
          .getAttribute("aria-checked"),
      ).toBe("false"),
    );
  });

  // Round 5: one design for saves and the form (`desired` + a pending count).
  function deferredPut() {
    const saves: Array<(v: unknown) => void> = [];
    const putSettings = vi.fn(
      (_body: Record<string, unknown>) =>
        new Promise((resolve) => {
          saves.push(resolve);
        }),
    );
    return { saves, putSettings };
  }
  const quietOn = () =>
    notificationSettings({
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
    });

  it("two quick channel changes: the second never jumps back, and both land", async () => {
    const { saves, putSettings } = deferredPut();
    renderSettings(fakeNotificationsApi({ putSettings }));
    const record = (await screen.findByLabelText(
      "New record",
    )) as HTMLButtonElement;
    const checkIn = screen.getByLabelText(
      "Check-in submitted",
    ) as HTMLButtonElement;
    pickChannel(record, "off");
    pickChannel(checkIn, "off");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    const first = notificationSettings({
      revision: 3,
      channels: { ...notificationSettings().channels, record_hit: "off" },
    });
    await act(async () => saves[0]!(first));
    // The first save landing doesn't put Check-in back while its save waits.
    expect(channelOf("Check-in submitted")).toBe("off");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      channels: { check_in_completed: "off" },
      expectedRevision: 3,
    });
    await act(async () =>
      saves[1]!(
        notificationSettings({
          revision: 4,
          channels: {
            ...notificationSettings().channels,
            record_hit: "off",
            check_in_completed: "off",
          },
        }),
      ),
    );
    expect(channelOf("Check-in submitted")).toBe("off");
    expect(channelOf("New record")).toBe("off");
  });

  it("a queued quiet-hours edit survives an earlier save landing; the toggle then sends it", async () => {
    const { saves, putSettings } = deferredPut();
    renderSettings(
      fakeNotificationsApi({
        settings: vi.fn().mockResolvedValue(quietOn()),
        putSettings,
      }),
    );
    pickChannel(await screen.findByLabelText("New record"), "off");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    const from = screen.getByLabelText("From") as HTMLInputElement;
    focusOn(from);
    fireEvent.change(from, { target: { value: "22:00" } });
    blurOff(from);
    // The channel save lands (its copy still has From at 21:00).
    await act(async () =>
      saves[0]!(
        notificationSettings({
          revision: 3,
          channels: { ...notificationSettings().channels, record_hit: "off" },
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
    );
    expect(from.value).toBe("22:00");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      quietHours: { enabled: true, from: "22:00", until: "07:00" },
      expectedRevision: 3,
    });
    fireEvent.click(screen.getByRole("switch", { name: "Use quiet hours" }));
    await act(async () =>
      saves[1]!(
        notificationSettings({
          revision: 4,
          quietHours: { enabled: true, from: "22:00", until: "07:00" },
        }),
      ),
    );
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(3));
    expect(putSettings.mock.calls[2]![0]).toEqual({
      quietHours: { enabled: false, from: "22:00", until: "07:00" },
      expectedRevision: 4,
    });
  });

  it("changing a time back while its save is in flight stores the final value", async () => {
    const { saves, putSettings } = deferredPut();
    renderSettings(
      fakeNotificationsApi({
        settings: vi.fn().mockResolvedValue(quietOn()),
        putSettings,
      }),
    );
    const from = (await screen.findByLabelText("From")) as HTMLInputElement;
    focusOn(from);
    fireEvent.change(from, { target: { value: "22:00" } });
    blurOff(from);
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    // Back to 21:00 (the server's value) before the first save lands.
    focusOn(from);
    fireEvent.change(from, { target: { value: "21:00" } });
    blurOff(from);
    await act(async () =>
      saves[0]!(
        notificationSettings({
          revision: 3,
          quietHours: { enabled: true, from: "22:00", until: "07:00" },
        }),
      ),
    );
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
      expectedRevision: 3,
    });
    await act(async () =>
      saves[1]!(
        notificationSettings({
          revision: 4,
          quietHours: { enabled: true, from: "21:00", until: "07:00" },
        }),
      ),
    );
    expect(from.value).toBe("21:00");
  });

  it("a failed channel save goes back to the server's value; a queued change still saves", async () => {
    const putSettings = vi
      .fn()
      .mockRejectedValueOnce(apiError(500, null))
      .mockResolvedValueOnce(
        notificationSettings({
          revision: 3,
          channels: {
            ...notificationSettings().channels,
            check_in_completed: "off",
          },
        }),
      );
    renderSettings(fakeNotificationsApi({ putSettings }));
    const record = (await screen.findByLabelText(
      "New record",
    )) as HTMLButtonElement;
    pickChannel(record, "off");
    pickChannel("Check-in submitted", "off");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      channels: { check_in_completed: "off" },
      expectedRevision: 2,
    });
    await waitFor(() => expect(channelOf("New record")).toBe("push"));
    expect(channelOf("Check-in submitted")).toBe("off");
  });

  // Round 6: messages survive queued jobs; a failure never wipes a newer choice.
  function controlledPut() {
    const calls: Array<{
      resolve: (v: unknown) => void;
      reject: (e: unknown) => void;
    }> = [];
    const putSettings = vi.fn(
      (_body: Record<string, unknown>) =>
        new Promise((resolve, reject) => {
          calls.push({ resolve, reject });
        }),
    );
    return { calls, putSettings };
  }

  it("a 409 on the first of two queued saves keeps its notice after the queue drains", async () => {
    const { calls, putSettings } = controlledPut();
    renderSettings(fakeNotificationsApi({ putSettings }));
    pickChannel(await screen.findByLabelText("New record"), "off");
    pickChannel("Check-in submitted", "off");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    const current = notificationSettings({ revision: 9 });
    await act(async () =>
      calls[0]!.reject(apiError(409, { code: "revision_conflict", current })),
    );
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    await act(async () =>
      calls[1]!.resolve(notificationSettings({ revision: 10 })),
    );
    await waitFor(() => expect(channelOf("New record")).toBe("push"));
    expect(screen.getByText(/Updated on another device/)).toBeTruthy();
  });

  it("a 500 on the first save keeps its error, and doesn't wipe a newer choice for the same event", async () => {
    const { calls, putSettings } = controlledPut();
    renderSettings(
      fakeNotificationsApi({
        settings: vi
          .fn()
          .mockResolvedValue(notificationSettings({ emailAvailable: true })),
        putSettings,
      }),
    );
    const record = (await screen.findByLabelText(
      "New record",
    )) as HTMLButtonElement;
    pickChannel(record, "off");
    pickChannel(record, "email");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    await act(async () => calls[0]!.reject(apiError(500, null)));
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      channels: { record_hit: "email" },
      expectedRevision: 2,
    });
    await act(async () =>
      calls[1]!.resolve(
        notificationSettings({
          emailAvailable: true,
          revision: 3,
          channels: { ...notificationSettings().channels, record_hit: "email" },
        }),
      ),
    );
    await waitFor(() => expect(channelOf("New record")).toBe("email"));
    expect(screen.getByText("We couldn't save that change.")).toBeTruthy();
  });

  it("Off fails while Email is queued behind it: Email is what's saved", async () => {
    const { calls, putSettings } = controlledPut();
    renderSettings(
      fakeNotificationsApi({
        settings: vi
          .fn()
          .mockResolvedValue(notificationSettings({ emailAvailable: true })),
        putSettings,
      }),
    );
    const record = (await screen.findByLabelText(
      "New record",
    )) as HTMLButtonElement;
    pickChannel(record, "off");
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    expect(putSettings.mock.calls[0]![0]).toEqual({
      channels: { record_hit: "off" },
      expectedRevision: 2,
    });
    pickChannel(record, "email");
    await act(async () => calls[0]!.reject(apiError(500, null)));
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      channels: { record_hit: "email" },
      expectedRevision: 2,
    });
    expect(screen.getByText("We couldn't save that change.")).toBeTruthy();
  });

  it("a failed quiet-hours save doesn't wipe a newer time queued behind it", async () => {
    const { calls, putSettings } = controlledPut();
    renderSettings(
      fakeNotificationsApi({
        settings: vi.fn().mockResolvedValue(quietOn()),
        putSettings,
      }),
    );
    const from = (await screen.findByLabelText("From")) as HTMLInputElement;
    focusOn(from);
    fireEvent.change(from, { target: { value: "22:00" } });
    blurOff(from);
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(1));
    focusOn(from);
    fireEvent.change(from, { target: { value: "23:00" } });
    blurOff(from);
    await act(async () => calls[0]!.reject(apiError(500, null)));
    await waitFor(() => expect(putSettings).toHaveBeenCalledTimes(2));
    expect(putSettings.mock.calls[1]![0]).toEqual({
      quietHours: { enabled: true, from: "23:00", until: "07:00" },
      expectedRevision: 2,
    });
  });

  it("when a chip's count drops to 0, Today falls back to All", async () => {
    const n = fakeNotificationsApi({
      today: vi.fn().mockResolvedValue(todayPayload()),
    });
    renderCoach(<TodayContainer now={() => NOW} />, {
      route: "/coach/today",
      path: "/coach/today",
      api: fakeApi(),
      notifications: n,
    });
    fireEvent.click(await screen.findByRole("button", { name: /Flags/ }));
    fireEvent.click(
      screen.getByRole("button", { name: /Mark done: Tom Reid/ }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Flags/ })).toBeNull(),
    );
    expect(screen.queryByText("All clear")).toBeNull();
    const queue = screen.getByRole("list", { name: "Queue" });
    expect(within(queue).getAllByRole("listitem")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: /^All/ }).getAttribute("aria-pressed"),
    ).toBe("true");
  });
});

// ─── Part 2 web tweaks (Brad, 29 Nov) ────────────────────────────────────────

describe("the workspace opens on Today", () => {
  const signedIn = () =>
    saveSession({
      accessToken: "a.eyJleHAiOjk5OTk5OTk5OTl9.s",
      refreshToken: null,
      expiresAt: 9_999_999_999,
      email: "e@x.co",
    });

  it.each(["/coach", "/coach/somewhere-old"])(
    "%s lands on Today",
    async (route) => {
      signedIn();
      renderCoach(<CoachApp />, {
        route,
        path: "/coach/*",
        api: fakeApi(),
        notifications: fakeNotificationsApi({
          today: vi.fn().mockResolvedValue(todayPayload()),
        }),
      });
      await waitFor(() => expect(currentPath()).toBe("/coach/today"));
      expect(
        await screen.findByRole("heading", { name: "Today", level: 1 }),
      ).toBeTruthy();
    },
  );

  it("Clients still opens at its own address", async () => {
    signedIn();
    renderCoach(<CoachApp />, {
      route: "/coach/clients",
      path: "/coach/*",
      api: fakeApi(),
    });
    expect(
      await screen.findByRole("heading", { name: "Clients" }),
    ).toBeTruthy();
    expect(currentPath()).toBe("/coach/clients");
  });
});

describe("Today matches K1a (PER-200)", () => {
  const renderK1a = (roster = ROSTER) =>
    renderCoach(<TodayContainer now={() => NOW} />, {
      route: "/coach/today",
      path: "/coach/*",
      api: fakeApi({ roster: vi.fn().mockResolvedValue(roster) }),
      notifications: fakeNotificationsApi({
        today: vi.fn().mockResolvedValue(todayPayload()),
      }),
    });

  it("has a Today title, no tabs, and a Calendar link in Schedule today", async () => {
    renderK1a();
    const title = await screen.findByRole("heading", {
      name: "Today",
      level: 1,
    });
    expect(title.className).toBe("nt-title");
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
    const schedule = screen
      .getByRole("heading", { name: "Schedule today" })
      .closest("section")!;
    const calendar = within(schedule).getByRole("link", { name: "Calendar" });
    expect(calendar.getAttribute("href")).toBe("/coach/today/calendar");
    fireEvent.click(calendar);
    await waitFor(() => expect(currentPath()).toBe("/coach/today/calendar"));
  });

  it("Active clients shows the plan's seat cap", async () => {
    const active = ROSTER.data.filter((c) => c.status === "active").length;
    renderK1a({ ...ROSTER, seatLimit: 20 });
    const cell = (await screen.findByText("Active clients")).parentElement!;
    expect(cell.querySelector("b")!.textContent).toBe(`${active}/20`);
    expect(screen.getByText("Training · sessions")).toBeTruthy();
    expect(screen.getByText("Calories · days on target")).toBeTruthy();
    expect(screen.queryByText(/adherence/i)).toBeNull();
  });

  it("no seat cap when the roster sends none", async () => {
    const active = ROSTER.data.filter((c) => c.status === "active").length;
    renderK1a({ ...ROSTER, seatLimit: null });
    const cell = (await screen.findByText("Active clients")).parentElement!;
    expect(cell.querySelector("b")!.textContent).toBe(String(active));
  });

  it("every row keeps its time and its action together at the end", async () => {
    renderK1a();
    const queue = await screen.findByRole("list", { name: "Queue" });
    const rows = within(queue).getAllByRole("listitem");
    for (const row of rows) {
      const end = row.querySelector(".nt-qend")!;
      expect(end.querySelector(".nt-time")!.textContent).not.toBe("");
      // The action is in the DOM on every row (CSS shows it on the first,
      // hovered or focused row), so the keyboard can reach it.
      expect(
        end.querySelector(".nt-qact")!.querySelector("a, button"),
      ).toBeTruthy();
    }
    expect(
      within(rows[0]!).getByRole("link", { name: /^Review Sam Patel/ }),
    ).toBeTruthy();
    expect(
      within(rows[1]!).getByRole("button", { name: /Mark done: Tom Reid/ }),
    ).toBeTruthy();
  });
});

describe("Today PR 2: Client PRs and the facts line (PER-200)", () => {
  const renderWith = (payload = todayPayload()) =>
    renderCoach(<TodayContainer now={() => NOW} />, {
      route: "/coach/today",
      path: "/coach/*",
      api: fakeApi({ roster: vi.fn().mockResolvedValue(ROSTER) }),
      notifications: fakeNotificationsApi({
        today: vi.fn().mockResolvedValue(payload),
      }),
    });

  const withHighlights = (highlights: Record<string, unknown>) =>
    todayPayload({
      queue: [
        todayItem({
          facts: { formTitle: "Weekly check-in", late: false, highlights },
        }),
      ],
      counts: { total: 1, byKind: { check_in_completed: 1 } },
    });

  it("shows Client PRs this week as the last strip cell, in gold", async () => {
    renderWith(todayPayload({ clientPrsThisWeek: 6 }));
    const cell = (await screen.findByText("Client PRs this week"))
      .parentElement!;
    expect(cell.className).toBe("nt-gold");
    expect(cell.querySelector("b")!.textContent).toBe("6");
    const strip = cell.parentElement!;
    expect(strip.lastElementChild).toBe(cell);
    expect(strip.style.gridTemplateColumns).toBe("repeat(5, minmax(0, 1fr))");
  });

  it("leaves the cell out when the server sent no count", async () => {
    renderWith();
    await screen.findByText("Need you");
    expect(screen.queryByText("Client PRs this week")).toBeNull();
  });

  it("the check-in row shows weight, sessions and energy when all are shared", async () => {
    renderWith(
      withHighlights({
        weightKg: 82.4,
        weightChangeKg: 0.4,
        sessions: { done: 4, target: 4 },
        scale: { label: "energy", value: 4, max: 5 },
      }),
    );
    expect(
      await screen.findByText("82.4 kg (+0.4) · 4 of 4 sessions · energy 4/5"),
    ).toBeTruthy();
    expect(screen.queryByText("New answers to review")).toBeNull();
  });

  it("without Weight or Workouts shared, the row shows only what's left", async () => {
    // The server leaves weight and sessions out when they aren't shared.
    renderWith(
      withHighlights({ scale: { label: "energy", value: 4, max: 5 } }),
    );
    expect(await screen.findByText("energy 4/5")).toBeTruthy();
    expect(screen.queryByText(/kg/)).toBeNull();
    expect(screen.queryByText(/of \d+ sessions/)).toBeNull();
    // Review still opens the full check-in answers.
    expect(
      screen
        .getByRole("link", { name: /^Review Sam Patel/ })
        .getAttribute("href"),
    ).toBe(`/coach/clients/${SAM.id}/check-ins`);
  });
});

// ─── PER-201: C10e and C6b fidelity ─────────────────────────────────────────

describe("C10e and C6b match the canvas (PER-201)", () => {
  it("rows carry type icons and pills carry an icon beside the word", async () => {
    renderFeed(withFeed());
    const sam = await screen.findByRole("region", { name: "Sam Patel" });
    const icons = [...sam.querySelectorAll(".nt-ricon")].map(
      (i) => (i as HTMLElement).dataset.icon,
    );
    expect(icons).toEqual(["checkin", "workout"]);
    const trained = within(sam).getByText("Trained");
    expect(trained.className).toContain("pl ok");
    expect(trained.querySelector("svg")).toBeTruthy();
    const tom = screen.getByRole("region", { name: "Tom Reid" });
    const outstanding = within(tom).getByText("Outstanding");
    expect(outstanding.className).toContain("pl warn");
    expect(outstanding.querySelector("circle")).toBeTruthy();
    // An action replaces the pill: a new check-in offers Review only.
    expect(within(sam).getByRole("link", { name: "Review" })).toBeTruthy();
    expect(within(sam).queryByText("Done")).toBeNull();
  });

  it("Open client is violet and Mark read grey", async () => {
    renderFeed(withFeed());
    const sam = await screen.findByRole("region", { name: "Sam Patel" });
    expect(
      within(sam).getByRole("link", { name: "Open client" }).className,
    ).toBe("lk");
    expect(
      within(sam).getByRole("button", { name: "Mark Sam Patel read" })
        .className,
    ).toContain("lk quiet");
  });

  it("type chips are All, Check-ins, Forms, Workouts; the client filter is the canvas dropdown", async () => {
    renderFeed(withFeed());
    const types = await screen.findByRole("group", { name: "Type" });
    expect(
      within(types)
        .getAllByRole("button")
        .map((b) => b.textContent?.replace(/\d+/g, "").trim()),
    ).toEqual(["All", "Check-ins", "Forms", "Workouts"]);
    const who = screen.getByRole("combobox", { name: "Client" });
    expect(who.textContent).toBe("All clients");
    expect(who.querySelectorAll("svg")).toHaveLength(2);
    expect(document.querySelector("select")).toBeNull();
  });

  it("the dropdown works from the keyboard and closes on a click outside", async () => {
    renderFeed(withFeed());
    const who = await screen.findByRole("combobox", { name: "Client" });
    fireEvent.keyDown(who, { key: "ArrowDown" });
    expect(who.getAttribute("aria-expanded")).toBe("true");
    expect(who.getAttribute("aria-activedescendant")).toBe("nt-who-opt-0");
    fireEvent.keyDown(who, { key: "End" });
    fireEvent.keyDown(who, { key: "ArrowDown" });
    expect(who.getAttribute("aria-activedescendant")).toBe("nt-who-opt-3");
    fireEvent.keyDown(who, { key: "Home" });
    fireEvent.keyDown(who, { key: "ArrowUp" });
    fireEvent.keyDown(who, { key: "ArrowDown" });
    fireEvent.keyDown(who, { key: "x" });
    fireEvent.keyDown(who, { key: "Enter" });
    expect(who.getAttribute("aria-expanded")).toBe("false");
    expect(who.textContent).toBe("Lena Ortiz");
    // Escape closes without choosing.
    fireEvent.keyDown(who, { key: "Enter" });
    fireEvent.keyDown(who, { key: "ArrowDown" });
    fireEvent.keyDown(who, { key: "Escape" });
    expect(who.getAttribute("aria-expanded")).toBe("false");
    expect(who.textContent).toBe("Lena Ortiz");
    // A key that opens nothing while closed.
    fireEvent.keyDown(who, { key: "a" });
    expect(who.getAttribute("aria-expanded")).toBe("false");
    // Clicking the button again closes it; a click outside closes it.
    fireEvent.click(who);
    fireEvent.click(who);
    expect(who.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(who);
    const option = screen.getByRole("option", { name: "Tom Reid" });
    fireEvent.mouseEnter(option);
    fireEvent.mouseDown(option);
    expect(who.getAttribute("aria-expanded")).toBe("true");
    fireEvent.mouseDown(document.body);
    expect(who.getAttribute("aria-expanded")).toBe("false");
    // Choosing the current value changes nothing.
    fireEvent.click(who);
    fireEvent.keyDown(who, { key: " " });
    expect(who.textContent).toBe("Lena Ortiz");
    fireEvent.click(who);
    fireEvent.keyDown(who, { key: "Tab" });
    expect(who.getAttribute("aria-expanded")).toBe("false");
  });

  it("settings: You · settings eyebrow, styled dropdowns, quiet hours copy", async () => {
    renderSettings(
      fakeNotificationsApi({
        settings: vi.fn().mockResolvedValue(
          notificationSettings({
            emailAvailable: true,
            quietHours: { enabled: true, from: "21:00", until: "07:00" },
          }),
        ),
      }),
    );
    expect(await screen.findByText("You · settings")).toBeTruthy();
    expect(
      screen.getByText(
        "Notifications wait until quiet hours end. Emails still arrive.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("From")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Settings tab" })).toBeTruthy();
    expect(document.querySelector("select")).toBeNull();
    expect(screen.getAllByRole("combobox")).toHaveLength(12);
  });
});
