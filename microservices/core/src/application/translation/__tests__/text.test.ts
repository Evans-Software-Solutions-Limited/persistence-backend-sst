import { describe, expect, it } from "vitest";
import { isBareAnswer } from "../text";

const NAMES = ["Emma Schmidt", "Cora O'Neill"];

describe("isBareAnswer", () => {
  it.each([
    "Emma Schmidt",
    "emma",
    "Schmidt, Emma",
    "Cora O'Neill",
    "7",
    "7,5",
    "80 kg",
    "3x10",
    "07:30 Uhr",
    "12.03.2026",
    "3. März 2026",
    "Mo, 3. Mär.",
    "March 3rd",
    "3 Dec",
  ])("is one: %s", (text) => {
    expect(isBareAnswer(text, NAMES)).toBe(true);
  });

  it.each([
    "Knie",
    "Gut",
    "Stress",
    "Dr. Müller",
    "Montag",
    "Emma ist krank",
    "3 Tage krank",
    "80 kg zu schwer",
    "seit 3. März Schmerzen",
    "2 Ibuprofen",
    "",
    "👍",
  ])("isn't: %s", (text) => {
    expect(isBareAnswer(text, NAMES)).toBe(false);
  });
});
