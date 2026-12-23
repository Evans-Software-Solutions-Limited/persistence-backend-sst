import { setCurrentLanguage } from "@persistence/i18n";

import { usedLine } from "@/domain/services/homeWorkoutCarousel";

describe("usedLine in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  const now = new Date(2026, 11, 23, 12);
  const monday = new Date(2026, 11, 21, 9).toISOString();

  it("keeps the English line as it was", () => {
    expect(usedLine({ count: 12, lastAt: monday }, now)).toBe(
      "Used 12 times · last Mon",
    );
    expect(usedLine({ count: 1, lastAt: null }, now)).toBe("Used once");
  });

  it("writes the count and the weekday in German", () => {
    setCurrentLanguage("de");
    expect(usedLine({ count: 12, lastAt: monday }, now)).toBe(
      "12-mal genutzt · zuletzt Mo",
    );
    expect(usedLine({ count: 1, lastAt: null }, now)).toBe("Einmal genutzt");
  });
});
