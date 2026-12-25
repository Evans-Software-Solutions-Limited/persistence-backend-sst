// Tamagui themes.
//
// Tamagui looks a `$token` up in the theme before the tokens, so every colour
// name is a theme key here and every `$token` prop follows the mode by itself.
// The older semantic names (`background`, `borderColor`, …) sit beside them,
// set from the same table (LM1b, "Theme names, set from the tokens").

import {
  darkColours,
  lightColours,
  type ColourName,
  type Colours,
} from "./colours";

type Bare<K> = K extends `$${infer Name}` ? Name : never;

/** Theme keys have no `$`; the props that read them do. */
function bare<T extends Colours>(colours: T) {
  return Object.fromEntries(
    Object.entries(colours).map(([name, value]) => [name.slice(1), value]),
  ) as { [K in ColourName as Bare<K>]: string };
}

/** The names that point at the same token in both modes. */
function shared(t: Colours) {
  return {
    ...bare(t),

    primaryLight: t.$primaryBright,
    secondary: t.$gold,
    secondaryLight: t.$goldBright,
    secondaryDark: t.$gold7,

    background: t.$bg,
    backgroundSecondary: t.$surface,
    backgroundTertiary: t.$surface3,
    surfaceSecondary: t.$surface2,
    surfaceTertiary: t.$surface3,

    color: t.$text,
    colorSecondary: t.$text2,
    colorMuted: t.$text3,
    colorDisabled: t.$text4,
    placeholderColor: t.$text3,

    borderColor: t.$border,
    borderColorFocus: t.$primaryLine,
    borderColorError: t.$errorLine,
  };
}

export const darkTheme = {
  ...shared(darkColours),

  primaryDark: darkColours.$primary7,
  successLight: "#86EFAC",
  successDark: "#16A34A",
  warningLight: "#FCD34D",
  warningDark: "#D97706",
  errorLight: "#FCA5A5",
  errorDark: "#DC2626",
  infoLight: "#80DFFF",
  infoDark: "#0088A3",

  colorInverse: darkColours.$bg,

  backgroundHover: "rgba(34, 211, 238, 0.08)",
  backgroundPress: "rgba(34, 211, 238, 0.12)",
  backgroundFocus: "rgba(34, 211, 238, 0.16)",
  backgroundDisabled: "rgba(255, 255, 255, 0.08)",

  overlay: "rgba(10, 11, 18, 0.8)",
  shadowColor: "rgba(0, 0, 0, 0.4)",
  shadowColorFocus: "rgba(34, 211, 238, 0.25)",
};

export const lightTheme: Record<keyof typeof darkTheme, string> = {
  ...shared(lightColours),

  // "…Light" is words, "…Dark" is lines.
  primaryDark: lightColours.$primaryLine,
  successLight: lightColours.$successText,
  successDark: lightColours.$successLine,
  warningLight: lightColours.$warningText,
  warningDark: lightColours.$warningLine,
  errorLight: lightColours.$errorText,
  errorDark: lightColours.$errorLine,
  infoLight: lightColours.$infoText,
  infoDark: lightColours.$infoLine,

  colorInverse: "#FFFFFF",

  backgroundHover: "rgba(6,182,212,0.10)",
  backgroundPress: "rgba(6,182,212,0.16)",
  backgroundFocus: "rgba(6,182,212,0.20)",
  backgroundDisabled: "rgba(15,23,42,0.06)",

  overlay: lightColours.$scrim,
  shadowColor: "rgba(16,20,38,0.10)",
  shadowColorFocus: lightColours.$primaryGlow,
};

export const themes = {
  dark: darkTheme,
  light: lightTheme,
} as const;
