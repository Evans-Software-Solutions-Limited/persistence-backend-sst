import { currentLanguage } from "@persistence/i18n";

/** The text props that keep one word on one line. */
export type FitWordProps = {
  numberOfLines?: number;
  adjustsFontSizeToFit?: boolean;
  minimumFontScale?: number;
};

const ONE_LINE: FitWordProps = {
  numberOfLines: 1,
  adjustsFontSizeToFit: true,
  // Under half size, so that at the phone's largest text a word is still whole.
  minimumFontScale: 0.45,
};

/**
 * Props for a label in a narrow place, so a long word gets a little smaller
 * instead of breaking in the middle: "Abbrechen", not "Abbreche" and "n"
 * (PER-246). English words are short enough, and English must look exactly as
 * it did, so English gets no props. Nor does a label with a space in it, which
 * wraps between its words.
 */
export function fitWord(label: unknown): FitWordProps {
  if (currentLanguage() === "en" || typeof label !== "string") return {};
  // "Abmelden …" is one word too.
  return /\s/.test(label.replace(/\s*…$/, "").trim()) ? {} : ONE_LINE;
}

/** A button that starts at a height and grows when its label needs two lines. */
export const growingHeight = (height: number) => ({
  height: "auto" as const,
  minHeight: height,
  paddingVertical: 2,
});

/**
 * The height of a button that has a fixed one. English keeps it. In another
 * language a label on two lines at large text would spill out, so there the
 * button starts at that height and grows (PER-246).
 */
export function buttonHeight(height: number): {
  height: number | "auto";
  minHeight?: number;
  paddingVertical?: number;
} {
  return currentLanguage() === "en" ? { height } : growingHeight(height);
}

/**
 * Lets a row of links wrap in another language, so its last one can't run off
 * the screen at large text. English keeps its single row (PER-246).
 */
export function wrapRow(): { flexWrap?: "wrap" } {
  return currentLanguage() === "en" ? {} : { flexWrap: "wrap" };
}
