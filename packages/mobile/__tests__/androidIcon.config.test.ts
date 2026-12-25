import { readFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import type { ConfigContext, ExpoConfig } from "expo/config";

import getConfig from "../app.config";
import appJson from "../app.json";

const ICON = "./assets/icons/android-adaptive-icon.png";
const NOTIFICATION_ICON = "./assets/icons/adaptive-icon.png";

/** Android draws an adaptive icon on 108 units and promises only the circle
 * 66 units across in the middle is never cut off, whatever the shape. */
const CANVAS_UNITS = 108;
const SAFE_UNITS = 66;

interface Picture {
  size: number;
  /** Red, green, blue and alpha for each pixel. */
  pixels: Buffer;
}

/** Reads an 8-bit RGBA PNG, the only kind these icons are. */
function readPng(file: string): Picture {
  const png = readFileSync(path.resolve(__dirname, "..", file));
  const size = png.readUInt32BE(16);
  expect(png.readUInt32BE(20)).toBe(size);
  // Eight bits a channel, RGBA, not interlaced.
  expect([png[24], png[25], png[28]]).toEqual([8, 6, 0]);

  const data: Buffer[] = [];
  for (let at = 8; at < png.length; ) {
    const length = png.readUInt32BE(at);
    if (png.toString("latin1", at + 4, at + 8) === "IDAT")
      data.push(png.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(data));
  const row = size * 4;
  const pixels = Buffer.alloc(row * size);
  for (let y = 0; y < size; y++) {
    const filter = raw[y * (row + 1)];
    for (let i = 0; i < row; i++) {
      const at = y * row + i;
      const left = i >= 4 ? pixels[at - 4]! : 0;
      const up = y > 0 ? pixels[at - row]! : 0;
      const corner = i >= 4 && y > 0 ? pixels[at - row - 4]! : 0;
      const guess = left + up - corner;
      const [a, b, c] = [left, up, corner].map((v) => Math.abs(guess - v));
      const paeth = a! <= b! && a! <= c! ? left : b! <= c! ? up : corner;
      const add = [0, left, up, (left + up) >> 1, paeth][filter!]!;
      pixels[at] = raw[y * (row + 1) + 1 + i]! + add;
    }
  }
  return { size, pixels };
}

/** The visible pixels: their box, their total area and the furthest one's
 * outer corner from the centre, in pixels. */
function measure({ size, pixels }: Picture) {
  const box = { left: size, top: size, right: 0, bottom: 0 };
  let area = 0;
  let reach = 0;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const alpha = pixels[(y * size + x) * 4 + 3]!;
      if (alpha === 0) continue;
      area += alpha / 255;
      box.left = Math.min(box.left, x);
      box.top = Math.min(box.top, y);
      box.right = Math.max(box.right, x + 1);
      box.bottom = Math.max(box.bottom, y + 1);
      const across = Math.abs(x + 0.5 - size / 2) + 0.5;
      const down = Math.abs(y + 0.5 - size / 2) + 0.5;
      reach = Math.max(reach, Math.hypot(across, down));
    }
  return { ...box, area, reach };
}

const safeRadius = (size: number) => (size * SAFE_UNITS) / CANVAS_UNITS / 2;

describe("the Android app icon", () => {
  const originalVariant = process.env.APP_VARIANT;
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    if (originalVariant === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = originalVariant;
  });

  it.each(["production", "staging", "play-testing", "development"])(
    "is the Android picture, in colour and one colour, in the %s build",
    (variant) => {
      process.env.APP_VARIANT = variant;
      const config = getConfig({
        config: appJson.expo as unknown as ExpoConfig,
      } as ConfigContext);
      expect(config.android?.adaptiveIcon).toEqual({
        backgroundColor: "#0C111A",
        foregroundImage: ICON,
        monochromeImage: ICON,
      });
      // These would replace it on some phones.
      expect(config.icon).toBeUndefined();
      expect(config.android?.icon).toBeUndefined();
    },
  );

  it("keeps the whole logo inside the part Android never cuts off", () => {
    const icon = readPng(ICON);
    expect(icon.size).toBe(1024);
    expect(measure(icon).reach).toBeLessThan(safeRadius(icon.size));
    // The full-size logo doesn't fit, which is why the icon has its own file.
    const full = readPng(NOTIFICATION_ICON);
    expect(measure(full).reach).toBeGreaterThan(safeRadius(full.size));
  });

  it("is the same logo at two thirds size about the same centre", () => {
    const icon = measure(readPng(ICON));
    const full = measure(readPng(NOTIFICATION_ICON));
    for (const side of ["left", "top", "right", "bottom"] as const) {
      const expected = 512 + ((full[side] - 512) * 2) / 3;
      expect(Math.abs(icon[side] - expected)).toBeLessThanOrEqual(1);
    }
    expect(icon.area / full.area).toBeCloseTo(4 / 9, 3);
  });

  it("is only the logo's blue, on nothing", () => {
    const { pixels } = readPng(ICON);
    const colours = new Set<string>();
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 3]! > 0)
        colours.add([...pixels.subarray(i, i + 3)].join(","));
    expect([...colours]).toEqual(["0,148,255"]);
    expect(pixels[3]).toBe(0);
  });

  it("leaves the notification icon as it was", () => {
    const plugin = appJson.expo.plugins.find(
      (entry) => Array.isArray(entry) && entry[0] === "expo-notifications",
    );
    expect(plugin).toEqual([
      "expo-notifications",
      { icon: NOTIFICATION_ICON, color: "#0C111A" },
    ]);
  });
});
