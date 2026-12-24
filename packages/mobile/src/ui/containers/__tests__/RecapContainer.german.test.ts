import { setCurrentLanguage } from "@persistence/i18n";
import { buildRecap } from "@/domain/services/youPage";
import { musclesOf } from "@/domain/services/__tests__/youFixtures";
import { comparison, periodLabel, streakText } from "../RecapContainer";

jest.mock("expo-router", () => ({ router: { back: () => {} } }));

const NOW = new Date(2026, 11, 16, 18);

describe("recap wording in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("names months and compares in German", () => {
    const base = buildRecap({
      period: "month",
      now: NOW,
      sessions: [],
      records: [],
      musclesOf,
    });
    const more = { ...base, totals: { ...base.totals, workouts: 2 } };
    expect(comparison(more, NOW)).toBe("2 more than November");
    setCurrentLanguage("de");
    expect(periodLabel("month", NOW)).toBe("Dezember");
    expect(comparison(more, NOW)).toBe("2 mehr als im November");
    expect(comparison(base, NOW)).toBe("So viele wie im November");
    expect(
      streakText([
        { streakType: "workout_streak", currentCount: 6, period: "weekly" },
      ] as never),
    ).toBe("6 Wo.");
  });
});
