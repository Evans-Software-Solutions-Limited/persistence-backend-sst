import { PALETTES } from "../palette";

const { dark, light } = PALETTES;

describe("the dark palette", () => {
  it("gives back exactly the values the code had written out", () => {
    expect(dark.line(0.08)).toBe("rgba(255,255,255,0.08)");
    expect(dark.wash("primary", 0.12)).toBe("rgba(34,211,238,0.12)");
    expect(dark.edge("primary", 0.45)).toBe("rgba(34,211,238,0.45)");
    expect(dark.edge("accentTrainer", 0.35)).toBe("rgba(167,139,250,0.35)");
    expect(dark.shadowOpacity(0.6)).toBe(0.6);
    expect(dark.pick("#00D4FF", "#0A7D9B")).toBe("#00D4FF");
  });
});

describe("the light palette", () => {
  it("draws white lines in ink, strong enough to see on white", () => {
    expect(light.line(0.08)).toBe("rgba(15,23,42,0.132)");
    expect(light.line(0.9)).toBe("rgba(15,23,42,1)");
  });

  it("washes with the fill and edges with the line colour", () => {
    expect(light.wash("primary", 0.1)).toBe("rgba(6,182,212,0.14)");
    expect(light.edge("primary", 0.4)).toBe("rgba(10,125,155,0.46)");
  });

  it("keeps shadows soft, and never stronger than dark's", () => {
    expect(light.shadowOpacity(0.4)).toBe(0.1);
    expect(light.shadowOpacity(0.6)).toBe(0.16);
    expect(light.shadowOpacity(0.05)).toBe(0.05);
  });

  it("picks the light value", () => {
    expect(light.pick("#00D4FF", "#0A7D9B")).toBe("#0A7D9B");
  });
});
