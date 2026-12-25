/**
 * Every colour name in the app, with its dark and its light value (PER-261,
 * canvas "Light mode" LM1b). Dark is what the app has always drawn: a value in
 * the first column never changes. `__tests__/colours.test.ts` locks both
 * columns and checks the contrast of the light one.
 *
 * Each accent has three jobs. `$primary` is a fill, `$primaryText` is words
 * and icons, `$primaryLine` is rings, bars, charts and outlines. In dark all
 * three are the same colour; in light they are not, because the bright fills
 * can't be read on white. See README.md for how to use them.
 */
const TABLE = {
  // ── Surfaces
  $bg: ["#0A0B12", "#F4F5F9"], // the page
  $surface: ["#12141D", "#FFFFFF"], // a card, sheet or bar
  $surface2: ["#1A1D29", "#EBEDF4"], // wells: inputs, chat bubbles, tiles
  $surface3: ["#232735", "#DFE2EC"], // tracks, avatars, quiet pills
  $surface4: ["#2D3243", "#D3D8E5"], // grab handles, skeleton shine
  $surface5: ["#3A4055", "#C3C9D8"], // deepest neutral
  /** A muscle that wasn't trained (PER-60 canvas note `n3b_shade`). */
  $bodyMapIdle: ["#2A2F3F", "#D5DAE6"],

  // ── Text
  $text: ["#F4F4F8", "#0F1118"],
  $text2: ["#C2C2CE", "#3F4352"],
  $text3: ["#8A8A98", "#5A5F70"], // labels, hints
  $text4: ["#5C5C68", "#7B8192"], // disabled only: too faint to read
  $text5: ["#383841", "#B4BBCC"], // decoration only

  // ── Lines
  $border: ["rgba(255,255,255,0.06)", "rgba(15,23,42,0.10)"],
  $border2: ["rgba(255,255,255,0.10)", "rgba(15,23,42,0.16)"],
  $border3: ["rgba(255,255,255,0.16)", "rgba(15,23,42,0.26)"],
  /** Empty tick boxes and radios, a switch that is off. */
  $controlLine: ["#5C5C68", "#80869A"],

  // ── Cyan: the athlete, and every action
  $primary: ["#22D3EE", "#06B6D4"],
  $primaryInk: ["#042F39", "#042F39"],
  $primaryText: ["#22D3EE", "#095C6E"],
  $primaryLine: ["#22D3EE", "#0A7D9B"],
  $primaryBright: ["#67E8F9", "#095C6E"],
  $primary7: ["#0E7490", "#22D3EE"],
  $primaryDim: ["rgba(34,211,238,0.10)", "rgba(6,182,212,0.14)"],
  $primaryGlow: ["rgba(34,211,238,0.22)", "rgba(10,125,155,0.26)"],

  // ── Violet: the coach
  $accentTrainer: ["#A78BFA", "#9775F8"],
  $accentTrainerInk: ["#1E1B4B", "#1E1B4B"],
  $accentTrainerText: ["#A78BFA", "#5B21B6"],
  $accentTrainerLine: ["#A78BFA", "#6D28D9"],
  $accentTrainerBright: ["#C4B5FD", "#5B21B6"],
  $accentTrainer7: ["#6D28D9", "#A78BFA"],
  $accentTrainerDim: ["rgba(167,139,250,0.10)", "rgba(151,117,248,0.14)"],
  $accentTrainerGlow: ["rgba(167,139,250,0.22)", "rgba(109,40,217,0.26)"],

  // ── Gold: records only
  $gold: ["#F5C518", "#F5C518"],
  $goldInk: ["#2A1F00", "#2A1F00"],
  $goldText: ["#F5C518", "#805A00"],
  $goldLine: ["#F5C518", "#B07D00"],
  $goldBright: ["#FCD34D", "#805A00"],
  $gold7: ["#B45309", "#805A00"],
  $goldDim: ["rgba(245,197,24,0.10)", "rgba(245,197,24,0.14)"],
  $goldGlow: ["rgba(245,197,24,0.20)", "rgba(176,125,0,0.28)"],

  // ── Ember: effort and energy
  $ember: ["#FB923C", "#FB923C"],
  $emberText: ["#FB923C", "#B93B0A"],
  $emberLine: ["#FB923C", "#EA580C"],
  $emberDim: ["rgba(251,146,60,0.10)", "rgba(251,146,60,0.14)"],
  $emberGlow: ["rgba(251,146,60,0.20)", "rgba(234,88,12,0.24)"],

  // ── Status, and the partners in Train Together
  $success: ["#34D399", "#34D399"],
  $successText: ["#34D399", "#046B4E"],
  $successLine: ["#34D399", "#059669"],
  $successDim: ["rgba(52,211,153,0.12)", "rgba(52,211,153,0.17)"],
  $warning: ["#FBBF24", "#FBBF24"],
  $warningText: ["#FBBF24", "#92500A"],
  $warningLine: ["#FBBF24", "#C76A05"],
  $error: ["#F87171", "#F87171"],
  $errorText: ["#F87171", "#C01C1C"],
  $errorLine: ["#F87171", "#DC2626"],
  $errorDim: ["rgba(248,113,113,0.12)", "rgba(248,113,113,0.17)"],
  $info: ["#60A5FA", "#60A5FA"],
  $infoText: ["#60A5FA", "#1D4ED8"],
  $infoLine: ["#60A5FA", "#2563EB"],
  $infoDim: ["rgba(96,165,250,0.12)", "rgba(96,165,250,0.17)"],
  $infoBorder: ["rgba(96,165,250,0.35)", "rgba(37,99,235,0.40)"],

  // ── Roles the boards draw but LM1b doesn't name
  /** Words on an ember, green, amber, red or blue fill: dark in both modes. */
  $ink: ["#0A0B12", "#0A0B12"],
  /** Words on the older red button: white in dark, dark in light. */
  $onDanger: ["#FFFFFF", "#0A0B12"],
  /** The 8% line under headers and between rows. */
  $hairline: ["rgba(255,255,255,0.08)", "rgba(15,23,42,0.132)"],
  /**
   * The 1pt rim of a solid accent (a filled button, a badge). Dark needs none;
   * in light the fill is too close to white to be seen without it.
   */
  $primaryEdge: ["transparent", "#0A7D9B"],
  $accentTrainerEdge: ["transparent", "#6D28D9"],
  $goldEdge: ["transparent", "#B07D00"],
  $emberEdge: ["transparent", "#EA580C"],
  $successEdge: ["transparent", "#059669"],
  $warningEdge: ["transparent", "#C76A05"],
  $errorEdge: ["transparent", "#DC2626"],
  $infoEdge: ["transparent", "#2563EB"],
  /** A card drawn in the raised grey: white in light, where grey looks muddy. */
  $cardRaised: ["#1A1D29", "#FFFFFF"],
  /** A switcher's track, and the option that's chosen. */
  $segment: ["#1A1D29", "#DFE2EC"],
  $segmentOn: ["#2D3243", "#FFFFFF"],
  /** Toasts, and anything else that floats in the light grey. */
  $floating: ["#2D3243", "#FFFFFF"],
  /** A placeholder drawn in `$text4` today: light needs it readable. */
  $placeholder: ["#5C5C68", "#5A5F70"],
  /** Behind sheets, menus and dialogs. */
  $scrim: ["rgba(5,6,10,0.70)", "rgba(15,17,28,0.46)"],
  /** `shadowColor`, with its strength from `shadowOpacity()`. */
  $shadow: ["#000000", "#101426"],
} as const satisfies Record<`$${string}`, readonly [string, string]>;

export type ColourName = keyof typeof TABLE;
export type Colours = Readonly<Record<ColourName, string>>;

type Column<I extends 0 | 1> = {
  readonly [K in ColourName]: (typeof TABLE)[K][I];
};

function column<I extends 0 | 1>(i: I): Column<I> {
  return Object.freeze(
    Object.fromEntries(Object.entries(TABLE).map(([k, v]) => [k, v[i]])),
  ) as Column<I>;
}

export const darkColours = column(0);
export const lightColours = column(1);
