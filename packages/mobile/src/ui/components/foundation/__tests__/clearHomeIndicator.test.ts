import { clearHomeIndicator, HOME_INDICATOR_GAP } from "../clearHomeIndicator";

describe("clearHomeIndicator", () => {
  it("keeps the designed spacing on a device with no home indicator", () => {
    expect(clearHomeIndicator(24, 0)).toBe(24);
  });

  it("sits the footer a gap above a Face ID iPhone's home indicator", () => {
    expect(clearHomeIndicator(24, 34)).toBe(34 + HOME_INDICATOR_GAP);
  });

  it("never shrinks a designed spacing that already clears it", () => {
    expect(clearHomeIndicator(60, 34)).toBe(60);
  });
});
