import {
  backToEnglish,
  leftAfterGerman,
} from "../../../../__tests__/coachLeftInEnglish";
import { setCurrentLanguage } from "@persistence/i18n";
import { StyleSheet, type TextStyle } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import type { CoachNotificationSettings } from "@/domain/models/coachNotifications";
import type { CoachSettingsSaveError } from "@/domain/ports/api.port";
import type { Result } from "@/shared/errors";
import { fail, ok } from "@/shared/errors";
import {
  CONFLICT_NOTICE,
  CoachNotificationSettingsContainer,
  OFFLINE_SAVE_ERROR,
  SAVE_ERROR,
} from "@/ui/containers/CoachNotificationSettingsContainer";
import {
  NEED_BOTH_MESSAGE,
  SAME_MESSAGE,
  TIME_MESSAGE,
} from "@/ui/forms/coachNotificationSettingsForms";
import { ME, harness, settings } from "./coachNotificationsKit";

const mockBack = jest.fn();
const mockParams: { from?: string } = {};
jest.mock("expo-router", () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack }),
  useLocalSearchParams: () => mockParams,
}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: jest.fn(async () => ({})),
}));

const settle = () => act(async () => {});

function setUp(s: CoachNotificationSettings = settings(), online = true) {
  const h = harness({ online });
  h.api.coachNotificationSettings = s;
  return h;
}

const err = (
  over: Partial<CoachSettingsSaveError>,
): Result<CoachNotificationSettings, CoachSettingsSaveError> =>
  fail({ kind: "api", code: "unknown", message: "x", ...over });

describe("CoachNotificationSettingsContainer (C6e)", () => {
  it("one row per event; email stays hidden; a choice saves with the revision", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    expect(v.getByLabelText("Workout completed, Off")).toBeTruthy();
    expect(v.getByLabelText("New record, Notification")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    expect(v.getByTestId("coach-settings-option-record_hit-push")).toBeTruthy();
    expect(
      v.queryByTestId("coach-settings-option-record_hit-email"),
    ).toBeNull();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    expect(v.queryByTestId("coach-settings-options-record_hit")).toBeNull();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls).toEqual([
      { channels: { record_hit: "off" }, expectedRevision: 1 },
    ]);
    expect(h.storage.getCachedCoachNotificationSettings(ME)?.revision).toBe(2);
    expect(v.getByLabelText("New record, Off")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-settings-back"));
    expect(mockBack).toHaveBeenCalled();
    expect(v.getByLabelText("Back to Notifications")).toBeTruthy();
  });

  it("C6e: the back link reads You when opened from Coach You (PER-216)", async () => {
    mockParams.from = "you";
    try {
      const h = setUp();
      const v = h.render(<CoachNotificationSettingsContainer />);
      await settle();
      expect(v.getByLabelText("Back to You")).toBeTruthy();
      expect(v.queryByLabelText("Back to Notifications")).toBeNull();
    } finally {
      delete mockParams.from;
    }
  });

  it("C6e: canvas rows and words, coloured values, the switch on the row (PER-187)", async () => {
    const h = setUp(
      settings({
        defaults: {
          ...settings().defaults,
          progress_photos_added: "off",
        },
      }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    expect(v.getByText("Client events")).toBeTruthy();
    expect(v.getByLabelText("Check-in overdue, Notification")).toBeTruthy();
    expect(v.getByLabelText("Workout missed, Notification")).toBeTruthy();
    // A canvas event the server reports gets its row; one it doesn't, waits.
    expect(v.getByLabelText("Progress photos added, Off")).toBeTruthy();
    expect(v.queryByText("Habit streak broken")).toBeNull();
    expect(v.queryByText("Meal plan not opened for 3 days")).toBeNull();
    // No intro line and no per-client section (not on the canvas).
    expect(
      v.queryByText("Choose how each client event reaches you."),
    ).toBeNull();
    expect(v.queryByText("Per client")).toBeNull();
    const color = (kind: string) =>
      (
        (StyleSheet.flatten(
          v.getByTestId(`coach-settings-value-${kind}`).props.style,
        ) ?? {}) as TextStyle
      ).color;
    expect(color("record_hit")).toBe("#C4B5FD");
    expect(color("workout_completed")).toBe("#8A8A98");

    // The switch is on the row: turning it on saves and shows the times.
    expect(v.queryByTestId("coach-settings-quiet")).toBeNull();
    fireEvent(
      v.getByTestId("coach-settings-quiet-switch"),
      "valueChange",
      true,
    );
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls.at(-1)).toEqual({
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
      expectedRevision: 1,
    });
    expect(v.getByTestId("coach-settings-quiet-from")).toBeTruthy();
    // Turning it off leaves the panel as the coach had it.
    fireEvent(
      v.getByTestId("coach-settings-quiet-switch"),
      "valueChange",
      false,
    );
    await settle();
    expect(v.getByTestId("coach-settings-quiet")).toBeTruthy();
    expect(v.queryByTestId("coach-settings-quiet-from")).toBeNull();
  });

  it("shows email choices when email is available", async () => {
    const h = setUp(settings({ emailAvailable: true }));
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    expect(v.getByTestId("coach-settings-option-record_hit-both")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    expect(v.getByText(/Emails still arrive/)).toBeTruthy();
  });

  it("two quick choices save one after the other, each with the latest revision", async () => {
    const h = setUp();
    let release!: () => void;
    h.api.putCoachNotificationSettingsResults.push(
      new Promise((resolve) => {
        release = () =>
          resolve(
            ok(settings({ channels: { record_hit: "off" }, revision: 2 })),
          );
      }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    fireEvent.press(v.getByTestId("coach-settings-row-message_received"));
    fireEvent.press(
      v.getByTestId("coach-settings-option-message_received-off"),
    );
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls).toHaveLength(1);
    // The second change shows while the first is still saving.
    expect(v.getByLabelText("Message, Off")).toBeTruthy();
    h.api.coachNotificationSettings = settings({
      channels: { record_hit: "off" },
      revision: 2,
    });
    await act(async () => release());
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls).toEqual([
      { channels: { record_hit: "off" }, expectedRevision: 1 },
      { channels: { message_received: "off" }, expectedRevision: 2 },
    ]);
    expect(v.getByLabelText("Message, Off")).toBeTruthy();
    expect(v.getByLabelText("New record, Off")).toBeTruthy();
  });

  it("quiet hours: on with the suggested window, times save when left", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    expect(v.getByLabelText("Quiet hours, Off")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    expect(v.getByText("In your time zone (Europe/London).")).toBeTruthy();
    fireEvent(
      v.getByTestId("coach-settings-quiet-switch"),
      "valueChange",
      true,
    );
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls.at(-1)).toEqual({
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
      expectedRevision: 1,
    });
    expect(
      v.getByLabelText("Quiet hours, 21:00–07:00 · set by you"),
    ).toBeTruthy();

    const from = v.getByTestId("coach-settings-quiet-from");
    fireEvent(from, "focus");
    fireEvent.changeText(from, "22:30");
    fireEvent(from, "blur");
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls.at(-1)).toEqual({
      quietHours: { enabled: true, from: "22:30", until: "07:00" },
      expectedRevision: 2,
    });
    // Leaving a field without a change sends nothing.
    const until = v.getByTestId("coach-settings-quiet-until");
    fireEvent(until, "focus");
    fireEvent(until, "blur");
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls).toHaveLength(2);

    fireEvent(
      v.getByTestId("coach-settings-quiet-switch"),
      "valueChange",
      false,
    );
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls.at(-1)).toEqual({
      quietHours: { enabled: false, from: "22:30", until: "07:00" },
      expectedRevision: 3,
    });
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    expect(v.queryByTestId("coach-settings-quiet")).toBeNull();
  });

  it("bad times are refused on the field and never sent", async () => {
    const h = setUp(
      settings({
        quietHours: { enabled: true, from: "21:00", until: "07:00" },
      }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    const from = v.getByTestId("coach-settings-quiet-from");
    fireEvent(from, "focus");
    fireEvent.changeText(from, "9pm");
    fireEvent(from, "blur");
    await settle();
    expect(v.getByText(TIME_MESSAGE)).toBeTruthy();
    fireEvent(from, "focus");
    fireEvent.changeText(from, "07:00");
    fireEvent(from, "blur");
    await settle();
    expect(v.getByText(SAME_MESSAGE)).toBeTruthy();
    fireEvent(from, "focus");
    fireEvent.changeText(from, "");
    fireEvent(from, "blur");
    await settle();
    expect(v.getByText(NEED_BOTH_MESSAGE)).toBeTruthy();
    expect(h.api.putCoachNotificationSettingsCalls).toHaveLength(0);
  });

  it("the server's 400 lands on the time field; other failures say so", async () => {
    const h = setUp(
      settings({
        quietHours: { enabled: true, from: "21:00", until: "07:00" },
      }),
    );
    h.api.putCoachNotificationSettingsResults.push(
      err({
        status: 400,
        serverCode: "invalid_settings",
        serverMessage: "quiet hours must differ",
      }),
      err({ status: 500 }),
      err({ code: "network" }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    const from = v.getByTestId("coach-settings-quiet-from");
    fireEvent(from, "focus");
    fireEvent.changeText(from, "22:00");
    fireEvent(from, "blur");
    await settle();
    expect(v.getByTestId("coach-settings-quiet-until-error")).toBeTruthy();
    expect(v.getByText(SAME_MESSAGE)).toBeTruthy();
    // The refused time goes back to the server's.
    expect(v.getByTestId("coach-settings-quiet-from").props.value).toBe(
      "21:00",
    );

    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    await settle();
    expect(v.getByText(SAVE_ERROR)).toBeTruthy();
    expect(v.getByLabelText("New record, Notification")).toBeTruthy();

    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    await settle();
    expect(v.getByText(OFFLINE_SAVE_ERROR)).toBeTruthy();
  });

  it("a failed save keeps a newer queued choice for the same event", async () => {
    const h = setUp();
    let release!: () => void;
    h.api.putCoachNotificationSettingsResults.push(
      new Promise((resolve) => {
        release = () => resolve(err({ status: 500 }));
      }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    await settle();
    // "Off" is on its way; the coach changes their mind before it lands.
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-push"));
    await settle();
    await act(async () => release());
    await settle();
    // The failed "off" doesn't undo the newer choice: it's sent next.
    expect(h.api.putCoachNotificationSettingsCalls).toEqual([
      { channels: { record_hit: "off" }, expectedRevision: 1 },
      { channels: { record_hit: "push" }, expectedRevision: 1 },
    ]);
    expect(v.getByText(SAVE_ERROR)).toBeTruthy();
  });

  it("changes made while a save is out go in its successor's body", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-push"));
    await settle();
    await settle();
    // Each body is built when it's sent, from the coach's latest choice.
    expect(h.api.putCoachNotificationSettingsCalls).toEqual([
      { channels: { record_hit: "push" }, expectedRevision: 1 },
      { channels: { record_hit: "push" }, expectedRevision: 2 },
    ]);
  });

  it("a quiet-hours failure reverts only quiet hours", async () => {
    const h = setUp();
    h.api.putCoachNotificationSettingsResults.push(err({ status: 500 }));
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    fireEvent(
      v.getByTestId("coach-settings-quiet-switch"),
      "valueChange",
      true,
    );
    await settle();
    expect(v.getByText(SAVE_ERROR)).toBeTruthy();
    expect(v.getByLabelText("Quiet hours, Off")).toBeTruthy();
  });

  it("409: takes the server's copy (or reloads it) and says so", async () => {
    const h = setUp();
    h.api.putCoachNotificationSettingsResults.push(
      err({
        status: 409,
        current: settings({ channels: { record_hit: "off" }, revision: 5 }),
      }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-row-message_received"));
    fireEvent.press(
      v.getByTestId("coach-settings-option-message_received-off"),
    );
    await settle();
    expect(v.getByText(CONFLICT_NOTICE)).toBeTruthy();
    expect(v.getByLabelText("New record, Off")).toBeTruthy();
    expect(v.getByLabelText("Message, Notification")).toBeTruthy();

    const h2 = setUp();
    h2.api.putCoachNotificationSettingsResults.push(
      err({ status: 409, current: null }),
    );
    const v2 = h2.render(<CoachNotificationSettingsContainer />);
    await settle();
    h2.api.coachNotificationSettings = settings({ revision: 7 });
    fireEvent.press(v2.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v2.getByTestId("coach-settings-option-record_hit-off"));
    await settle();
    await settle();
    expect(v2.getByText(CONFLICT_NOTICE)).toBeTruthy();
    expect(h2.storage.getCachedCoachNotificationSettings(ME)?.revision).toBe(7);
  });

  it("another device's change shows when nothing is pending", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    h.storage.cacheCoachNotificationSettings(
      ME,
      settings({ channels: { record_hit: "off" }, revision: 3 }),
    );
    await act(async () =>
      h.storage.emitChange("cached_coach_notification_settings"),
    );
    await settle();
    expect(v.getByLabelText("New record, Off")).toBeTruthy();
  });

  it("quiet hours turned off elsewhere drop the field being typed in", async () => {
    const h = setUp(
      settings({
        quietHours: { enabled: true, from: "21:00", until: "07:00" },
      }),
    );
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-quiet-row"));
    const from = v.getByTestId("coach-settings-quiet-from");
    fireEvent(from, "focus");
    fireEvent.changeText(from, "22:");
    h.storage.cacheCoachNotificationSettings(
      ME,
      settings({
        quietHours: { enabled: false, from: "21:00", until: "07:00" },
      }),
    );
    await act(async () =>
      h.storage.emitChange("cached_coach_notification_settings"),
    );
    await settle();
    expect(v.queryByTestId("coach-settings-quiet-from")).toBeNull();
    fireEvent(
      v.getByTestId("coach-settings-quiet-switch"),
      "valueChange",
      true,
    );
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls.at(-1)).toEqual({
      quietHours: { enabled: true, from: "21:00", until: "07:00" },
      expectedRevision: 1,
    });
  });

  it("offline: controls are off and it says so; failed loads", async () => {
    const h = setUp(settings(), false);
    h.storage.cacheCoachNotificationSettings(ME, settings());
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    expect(v.getByTestId("coach-settings-notice")).toBeTruthy();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
    await settle();
    expect(h.api.putCoachNotificationSettingsCalls).toHaveLength(0);

    const bad = harness();
    bad.api.shouldFail = true;
    bad.api.failError = { kind: "api", code: "not_found", message: "x" };
    const b = bad.render(<CoachNotificationSettingsContainer />);
    expect(b.getByTestId("coach-settings-loader")).toBeTruthy();
    await settle();
    expect(
      b.getByText("We couldn't load your notification settings."),
    ).toBeTruthy();
    bad.api.shouldFail = false;
    fireEvent.press(b.getByText("Retry"));
    await settle();

    const off = harness({ online: false });
    off.api.shouldFail = true;
    off.api.failError = { kind: "api", code: "not_found", message: "x" };
    const o = off.render(<CoachNotificationSettingsContainer />);
    await settle();
    expect(
      o.getByText("You're offline. Settings load when you're back online."),
    ).toBeTruthy();
  });
});

describe("CoachNotificationSettingsContainer in German (PER-246)", () => {
  afterEach(backToEnglish);

  it("the rows, an open choice and each save error follow the language", async () => {
    const h = setUp();
    const v = h.render(<CoachNotificationSettingsContainer />);
    await settle();
    fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
    expect(leftAfterGerman(v)).toEqual([]);
    expect(v.getByLabelText("Neuer Rekord, Mitteilung")).toBeTruthy();
    expect(v.getByLabelText("Zurück zu Mitteilungen")).toBeTruthy();
    backToEnglish();
    for (const [error, english, german] of [
      [
        err({ status: 500 }),
        SAVE_ERROR,
        "Diese Änderung konnte nicht gespeichert werden.",
      ],
      [
        err({ code: "network" }),
        OFFLINE_SAVE_ERROR,
        "Du bist offline. Einstellungen ändern kannst du, wenn du wieder online bist.",
      ],
    ] as const) {
      h.api.putCoachNotificationSettingsResults.push(error as never);
      if (!v.queryByTestId("coach-settings-option-record_hit-off"))
        fireEvent.press(v.getByTestId("coach-settings-row-record_hit"));
      fireEvent.press(v.getByTestId("coach-settings-option-record_hit-off"));
      await settle();
      expect(v.getByText(english)).toBeTruthy();
      act(() => setCurrentLanguage("de"));
      expect(v.getByText(german)).toBeTruthy();
      act(() => setCurrentLanguage("en"));
    }
  });
});
