import { setCurrentLanguage } from "@persistence/i18n";

import {
  formatMinutesFromSeconds,
  formatRelativeDay,
  formatShortDate,
  formatVolumeKg,
} from "../workoutDetailFormat";

const now = Date.parse("2026-07-12T12:00:00Z");

afterEach(() => setCurrentLanguage("en"));

describe("workout history formats", () => {
  it("keeps the English short dates for every month", () => {
    const months = Array.from({ length: 12 }, (_, month) =>
      formatShortDate(new Date(2026, month, 5, 12).toISOString()),
    );
    expect(months).toEqual(
      "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec"
        .split(" ")
        .map((m) => `${m} 5`),
    );
  });

  it("writes dates, ages, minutes and volume the German way", () => {
    setCurrentLanguage("de");

    expect(formatShortDate(new Date(2026, 11, 16, 12).toISOString())).toBe(
      "16. Dez.",
    );
    expect(formatRelativeDay("2026-07-11T09:00:00Z", now)).toBe("Gestern");
    expect(formatRelativeDay("2026-07-09T12:00:00Z", now)).toBe("vor 3 T.");
    expect(formatMinutesFromSeconds(2640)).toBe("44 Min.");
    expect(formatVolumeKg(6240)).toBe("6.240 kg");
  });
});
