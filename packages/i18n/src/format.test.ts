import {
  formatDate,
  formatMeasure,
  formatMoney,
  formatNumber,
  formatTime,
} from "./format";

// `Intl` puts a no-break space before "€" and "£" in German.
const plain = (text: string) => text.replace(/\u00a0/g, " ");
const date = new Date("2026-12-16T07:00:00Z");

describe("formatting", () => {
  it("writes numbers the way each language does", () => {
    expect(formatNumber(6210, "en")).toBe("6,210");
    expect(formatNumber(6210, "de")).toBe("6.210");
    expect(formatMeasure(1.2, "l", "de")).toBe("1,2 l");
    expect(formatMeasure(82.5, "kg", "en", { minimumFractionDigits: 2 })).toBe(
      "82.50 kg",
    );
  });

  it("writes money from minor units", () => {
    expect(formatMoney(999, "GBP", "en")).toBe("£9.99");
    expect(plain(formatMoney(999, "EUR", "de"))).toBe("9,99 €");
  });

  it("writes dates in the language's order", () => {
    const options = {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    } as const;
    expect(formatDate(date, "en", options)).toBe("16 Dec");
    expect(formatDate(date, "de", options)).toBe("16. Dez.");
  });

  it("uses the 24-hour clock, midnight included", () => {
    expect(formatTime(date, "en", "UTC")).toBe("07:00");
    expect(formatTime(date, "de", "Europe/Berlin")).toBe("08:00");
    expect(formatTime(new Date("2026-12-16T00:05:00Z"), "en", "UTC")).toBe(
      "00:05",
    );
  });
});
