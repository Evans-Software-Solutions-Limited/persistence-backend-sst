import { act, cleanup, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { longDay, reminderLabel, weekTitle } from "../calendar/lib";
import { scheduleResolver, blankValues } from "../calendar/scheduleForm";
import {
  checkInFacts,
  describeEvent,
  longDate,
  shortTime,
} from "../notifications/lib";
import { NotificationsContainer } from "../notifications/NotificationsContainer";
import { fakeApi, renderCoach } from "./helpers";
import {
  NOW,
  event,
  fakeNotificationsApi,
  feedPage,
} from "./notificationsFixtures";

/** PER-246: Today, Notifications and the calendar in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));

const nineNovember = new Date(2026, 10, 9, 8, 0).toISOString();

describe("notices in German", () => {
  it("writes dates and numbers the German way", () => {
    switchTo("de");
    expect(longDate(NOW)).toBe("Mittwoch, 25. November");
    expect(shortTime(nineNovember, NOW)).toBe("9. Nov.");
    expect(longDay(NOW)).toBe("Mi., 25. Nov.");
    expect(weekTitle(new Date(2026, 10, 23))).toBe(
      "KW 48 · 23. Nov. – 29. Nov.",
    );
    expect(checkInFacts({ weightKg: 82.4, weightChangeKg: 0.4 })).toBe(
      "82,4 kg (+0,4)",
    );
  });

  it("counts in the singular and the plural", () => {
    switchTo("de");
    expect(reminderLabel(1440)).toBe("1 Tag");
    expect(reminderLabel(2880)).toBe("2 Tage");
    const missed = (done: number) =>
      describeEvent(
        event({ kind: "training_behind", payload: { done, target: 3 } }),
        NOW,
      ).title;
    expect(missed(2)).toBe("1 Einheit verpasst");
    expect(missed(1)).toBe("2 Einheiten verpasst");
  });

  it("changes an open screen with the language", async () => {
    renderCoach(<NotificationsContainer now={() => NOW} />, {
      route: "/coach/notifications",
      path: "/coach/notifications",
      api: fakeApi(),
      notifications: fakeNotificationsApi({
        feed: async () => feedPage(),
      } as never),
    });
    await screen.findByRole("button", { name: "Mark all read" });
    expect(screen.getByText("Weekly check-in done")).toBeTruthy();
    switchTo("de");
    expect(
      screen.getByRole("button", { name: "Alle als gelesen markieren" }),
    ).toBeTruthy();
    expect(screen.getByText("Weekly check-in erledigt")).toBeTruthy();
    expect(screen.getByRole("button", { name: /^Formulare/ })).toBeTruthy();
  });

  it("checks the schedule form in the language in use then", async () => {
    const message = async () =>
      (
        await scheduleResolver(true)(
          { ...blankValues({ start: new Date(2099, 0, 5) }), date: "" },
          undefined,
          { fields: {}, shouldUseNativeValidation: false },
        )
      ).errors.date?.message;
    expect(await message()).toBe("Pick a date.");
    switchTo("de");
    expect(await message()).toBe("Wähle ein Datum.");
  });
});
