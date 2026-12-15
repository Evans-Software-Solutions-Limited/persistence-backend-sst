import {
  PHOTO_MAX_ZOOM,
  clampPan,
  clampZoom,
  coverSize,
  panLimit,
} from "../photoPanZoom";

describe("photoPanZoom", () => {
  const half = { width: 430, height: 390 };

  it("a portrait photo in a landscape half matches its width and overflows below", () => {
    expect(coverSize(half, 3 / 4)).toEqual({ width: 430, height: 430 / 0.75 });
  });

  it("a wide photo in a tall frame matches its height and overflows the sides", () => {
    expect(coverSize({ width: 200, height: 400 }, 4 / 3)).toEqual({
      width: 400 * (4 / 3),
      height: 400,
    });
  });

  it("an unknown size or an empty frame leaves the photo at the frame's size", () => {
    expect(coverSize(half, 0)).toEqual(half);
    expect(coverSize(half, Number.NaN)).toEqual(half);
    expect(coverSize({ width: 0, height: 390 }, 0.75)).toEqual({
      width: 0,
      height: 390,
    });
    expect(coverSize({ width: 430, height: 0 }, 0.75)).toEqual({
      width: 430,
      height: 0,
    });
  });

  it("can move by half of what overflows, more when zoomed, never less than 0", () => {
    expect(panLimit(573, 1, 390)).toBeCloseTo(91.5);
    expect(panLimit(430, 1, 430)).toBe(0);
    expect(panLimit(430, 2, 430)).toBe(215);
    expect(panLimit(300, 1, 430)).toBe(0);
  });

  it("holds a move inside its limit, both ways", () => {
    expect(clampPan(120, 91.5)).toBe(91.5);
    expect(clampPan(-120, 91.5)).toBe(-91.5);
    expect(clampPan(40, 91.5)).toBe(40);
    expect(clampPan(40, 0)).toBe(0);
  });

  it("zooms between the fitted photo and the closest zoom", () => {
    expect(clampZoom(0.4)).toBe(1);
    expect(clampZoom(2.5)).toBe(2.5);
    expect(clampZoom(9)).toBe(PHOTO_MAX_ZOOM);
  });
});
