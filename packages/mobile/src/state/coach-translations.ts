import { create } from "zustand";

import type { CoachTextLine } from "@/domain/services/coachText.service";
import { lineKey } from "@/domain/services/coachText.service";

/** The translated coaching text whose options are open (PER-246, M3). */
export type CoachTranslationOptions = {
  line: CoachTextLine;
  /** The text on screen, for Copy. */
  shown: string;
  /** Who wrote it, if they have a name. */
  authorName: string | null;
};

export interface CoachTranslationsState {
  /** Lines showing the original. Kept while the app is open. */
  originals: ReadonlySet<string>;
  /** Stays set while the sheet slides away, so the sheet keeps its text. */
  options: CoachTranslationOptions | null;
  open: boolean;
  toggleOriginal: (line: CoachTextLine) => void;
  openOptions: (options: CoachTranslationOptions) => void;
  close: () => void;
}

export const useCoachTranslations = create<CoachTranslationsState>((set) => ({
  originals: new Set(),
  options: null,
  open: false,
  toggleOriginal: (line) =>
    set((s) => {
      const originals = new Set(s.originals);
      const key = lineKey(line);
      if (!originals.delete(key)) originals.add(key);
      return { originals };
    }),
  openOptions: (options) => set({ options, open: true }),
  close: () => set({ open: false }),
}));
