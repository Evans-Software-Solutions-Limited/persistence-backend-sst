import { darkColours, lightColours, type ColourName } from "../colours";
import { darkTheme, lightTheme } from "../themes";

/** What the app drew before light mode (PER-261). None of these may change. */
const DARK_BEFORE_LIGHT_MODE = {
  $bg: "#0A0B12",
  $surface: "#12141D",
  $surface2: "#1A1D29",
  $surface3: "#232735",
  $surface4: "#2D3243",
  $surface5: "#3A4055",
  $text: "#F4F4F8",
  $text2: "#C2C2CE",
  $text3: "#8A8A98",
  $text4: "#5C5C68",
  $text5: "#383841",
  $border: "rgba(255,255,255,0.06)",
  $border2: "rgba(255,255,255,0.10)",
  $border3: "rgba(255,255,255,0.16)",
  $primary: "#22D3EE",
  $primaryBright: "#67E8F9",
  $primary7: "#0E7490",
  $primaryGlow: "rgba(34,211,238,0.22)",
  $primaryDim: "rgba(34,211,238,0.10)",
  $primaryInk: "#042F39",
  $gold: "#F5C518",
  $goldBright: "#FCD34D",
  $gold7: "#B45309",
  $goldGlow: "rgba(245,197,24,0.20)",
  $goldDim: "rgba(245,197,24,0.10)",
  $goldInk: "#2A1F00",
  $accentTrainer: "#A78BFA",
  $accentTrainerBright: "#C4B5FD",
  $accentTrainer7: "#6D28D9",
  $accentTrainerGlow: "rgba(167,139,250,0.22)",
  $accentTrainerDim: "rgba(167,139,250,0.10)",
  $accentTrainerInk: "#1E1B4B",
  $ember: "#FB923C",
  $emberGlow: "rgba(251,146,60,0.20)",
  $emberDim: "rgba(251,146,60,0.10)",
  $success: "#34D399",
  $successDim: "rgba(52,211,153,0.12)",
  $warning: "#FBBF24",
  $error: "#F87171",
  $errorDim: "rgba(248,113,113,0.12)",
  $info: "#60A5FA",
  $infoDim: "rgba(96,165,250,0.12)",
  $infoBorder: "rgba(96,165,250,0.35)",
  $bodyMapIdle: "#2A2F3F",
} as const;

/** Names light mode added. In dark each one is a colour already in use. */
const DARK_ADDED = {
  $controlLine: "#5C5C68",
  $primaryText: "#22D3EE",
  $primaryLine: "#22D3EE",
  $accentTrainerText: "#A78BFA",
  $accentTrainerLine: "#A78BFA",
  $goldText: "#F5C518",
  $goldLine: "#F5C518",
  $emberText: "#FB923C",
  $emberLine: "#FB923C",
  $successText: "#34D399",
  $successLine: "#34D399",
  $warningText: "#FBBF24",
  $warningLine: "#FBBF24",
  $errorText: "#F87171",
  $errorLine: "#F87171",
  $infoText: "#60A5FA",
  $infoLine: "#60A5FA",
  $ink: "#0A0B12",
  $onDanger: "#FFFFFF",
  $hairline: "rgba(255,255,255,0.08)",
  $primaryEdge: "transparent",
  $accentTrainerEdge: "transparent",
  $goldEdge: "transparent",
  $emberEdge: "transparent",
  $successEdge: "transparent",
  $warningEdge: "transparent",
  $errorEdge: "transparent",
  $infoEdge: "transparent",
  $cardRaised: "#1A1D29",
  $segment: "#1A1D29",
  $segmentOn: "#2D3243",
  $floating: "#2D3243",
  $placeholder: "#5C5C68",
  $scrim: "rgba(5,6,10,0.70)",
  $shadow: "#000000",
} as const;

/** Brad approved these on 25 Dec 2026 (canvas "Light mode", LM1b). */
const LIGHT = {
  $bg: "#F4F5F9",
  $surface: "#FFFFFF",
  $surface2: "#EBEDF4",
  $surface3: "#DFE2EC",
  $surface4: "#D3D8E5",
  $surface5: "#C3C9D8",
  $bodyMapIdle: "#D5DAE6",
  $text: "#0F1118",
  $text2: "#3F4352",
  $text3: "#5A5F70",
  $text4: "#7B8192",
  $text5: "#B4BBCC",
  $border: "rgba(15,23,42,0.10)",
  $border2: "rgba(15,23,42,0.16)",
  $border3: "rgba(15,23,42,0.26)",
  $controlLine: "#80869A",
  $primary: "#06B6D4",
  $primaryInk: "#042F39",
  $primaryText: "#095C6E",
  $primaryLine: "#0A7D9B",
  $primaryBright: "#095C6E",
  $primary7: "#22D3EE",
  $primaryDim: "rgba(6,182,212,0.14)",
  $primaryGlow: "rgba(10,125,155,0.26)",
  $accentTrainer: "#9775F8",
  $accentTrainerInk: "#1E1B4B",
  $accentTrainerText: "#5B21B6",
  $accentTrainerLine: "#6D28D9",
  $accentTrainerBright: "#5B21B6",
  $accentTrainer7: "#A78BFA",
  $accentTrainerDim: "rgba(151,117,248,0.14)",
  $accentTrainerGlow: "rgba(109,40,217,0.26)",
  $gold: "#F5C518",
  $goldInk: "#2A1F00",
  $goldText: "#805A00",
  $goldLine: "#B07D00",
  $goldBright: "#805A00",
  $gold7: "#805A00",
  $goldDim: "rgba(245,197,24,0.14)",
  $goldGlow: "rgba(176,125,0,0.28)",
  $ember: "#FB923C",
  $emberText: "#B93B0A",
  $emberLine: "#EA580C",
  $emberDim: "rgba(251,146,60,0.14)",
  $emberGlow: "rgba(234,88,12,0.24)",
  $success: "#34D399",
  $successText: "#046B4E",
  $successLine: "#059669",
  $successDim: "rgba(52,211,153,0.17)",
  $warning: "#FBBF24",
  $warningText: "#92500A",
  $warningLine: "#C76A05",
  $error: "#F87171",
  $errorText: "#C01C1C",
  $errorLine: "#DC2626",
  $errorDim: "rgba(248,113,113,0.17)",
  $info: "#60A5FA",
  $infoText: "#1D4ED8",
  $infoLine: "#2563EB",
  $infoDim: "rgba(96,165,250,0.17)",
  $infoBorder: "rgba(37,99,235,0.40)",
  $ink: "#0A0B12",
  $onDanger: "#0A0B12",
  $hairline: "rgba(15,23,42,0.132)",
  $primaryEdge: "#0A7D9B",
  $accentTrainerEdge: "#6D28D9",
  $goldEdge: "#B07D00",
  $emberEdge: "#EA580C",
  $successEdge: "#059669",
  $warningEdge: "#C76A05",
  $errorEdge: "#DC2626",
  $infoEdge: "#2563EB",
  $cardRaised: "#FFFFFF",
  $segment: "#DFE2EC",
  $segmentOn: "#FFFFFF",
  $floating: "#FFFFFF",
  $placeholder: "#5A5F70",
  $scrim: "rgba(15,17,28,0.46)",
  $shadow: "#101426",
} as const;

type Rgb = [number, number, number];

function parse(value: string): { rgb: Rgb; alpha: number } {
  const hex = /^#(..)(..)(..)$/.exec(value);
  if (hex)
    return {
      rgb: hex.slice(1).map((part) => parseInt(part, 16)) as Rgb,
      alpha: 1,
    };
  const [r, g, b, alpha] = value.match(/[\d.]+/g)!.map(Number);
  return { rgb: [r!, g!, b!], alpha: alpha ?? 1 };
}

/** What the eye gets: each colour laid over the one before it. */
function blend(...layers: string[]): Rgb {
  return layers.reduce<Rgb>(
    (under, layer) => {
      const { rgb, alpha } = parse(layer);
      return rgb.map((c, i) => c * alpha + under[i]! * (1 - alpha)) as Rgb;
    },
    [255, 255, 255],
  );
}

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: Rgb, b: Rgb) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

const ACCENTS = [
  "$primary",
  "$accentTrainer",
  "$gold",
  "$ember",
  "$success",
  "$warning",
  "$error",
  "$info",
] as const;
const INKS: Record<(typeof ACCENTS)[number], ColourName> = {
  $primary: "$primaryInk",
  $accentTrainer: "$accentTrainerInk",
  $gold: "$goldInk",
  $ember: "$ink",
  $success: "$ink",
  $warning: "$ink",
  $error: "$ink",
  $info: "$ink",
};
const PAGES = ["$bg", "$surface", "$surface2"] as const;

describe("dark", () => {
  it("draws every colour it did before light mode", () => {
    expect(darkColours).toMatchObject(DARK_BEFORE_LIGHT_MODE);
  });

  it("is locked, name by name", () => {
    expect(darkColours).toEqual({ ...DARK_BEFORE_LIGHT_MODE, ...DARK_ADDED });
  });

  it.each(ACCENTS)("draws %s the same for a fill, words and lines", (name) => {
    expect(darkColours[`${name}Text`]).toBe(darkColours[name]);
    expect(darkColours[`${name}Line`]).toBe(darkColours[name]);
  });
});

describe("light", () => {
  it("is what was approved", () => {
    expect(lightColours).toEqual(LIGHT);
  });

  const c = lightColours;

  it.each(
    PAGES.flatMap((page) =>
      (["$text", "$text2", "$text3", "$placeholder"] as const).map(
        (name) => [name, page] as const,
      ),
    ),
  )("%s can be read on %s", (name, page) => {
    expect(contrast(blend(c[name]), blend(c[page]))).toBeGreaterThanOrEqual(
      4.5,
    );
  });

  it.each(
    PAGES.flatMap((page) => ACCENTS.map((name) => [name, page] as const)),
  )("%s has words and lines that show on %s", (name, page) => {
    expect(
      contrast(blend(c[`${name}Text`]), blend(c[page])),
    ).toBeGreaterThanOrEqual(4.5);
    // Lines go on the page and on cards; on a grey well, use the Text colour.
    if (page !== "$surface2")
      expect(
        contrast(blend(c[`${name}Line`]), blend(c[page])),
      ).toBeGreaterThanOrEqual(3);
  });

  it.each(
    (
      [
        "$primary",
        "$accentTrainer",
        "$gold",
        "$ember",
        "$success",
        "$error",
        "$info",
      ] as const
    ).flatMap((name) =>
      (["$bg", "$surface"] as const).map((page) => [name, page] as const),
    ),
  )("%s words can be read on their own soft fill over %s", (name, page) => {
    expect(
      contrast(blend(c[`${name}Text`]), blend(c[page], c[`${name}Dim`])),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it.each(ACCENTS)("words on a solid %s stay dark and readable", (name) => {
    expect(
      contrast(blend(c[INKS[name]]), blend(c[name])),
    ).toBeGreaterThanOrEqual(4.5);
    expect(c[INKS[name]]).toBe(darkColours[INKS[name]]);
  });

  it.each(ACCENTS)("a solid %s has an edge that shows", (name) => {
    expect(
      contrast(blend(c[`${name}Edge`]), blend(c.$surface)),
    ).toBeGreaterThanOrEqual(3);
  });

  it("shows an empty tick box, radio or switch", () => {
    for (const page of ["$bg", "$surface"] as const)
      expect(
        contrast(blend(c.$controlLine), blend(c[page])),
      ).toBeGreaterThanOrEqual(3);
  });

  it("can be read in a switcher, chosen or not", () => {
    expect(contrast(blend(c.$text3), blend(c.$segment))).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(
      contrast(blend(c.$text), blend(c.$segmentOn)),
    ).toBeGreaterThanOrEqual(4.5);
  });
});

describe("every `$token` prop", () => {
  it("finds its colour in the theme, so it follows the mode", () => {
    for (const name of Object.keys(darkColours) as ColourName[]) {
      const key = name.slice(1) as keyof typeof darkTheme;
      expect(darkTheme[key]).toBe(darkColours[name]);
      expect(lightTheme[key]).toBe(lightColours[name]);
    }
  });
});
