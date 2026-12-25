import { useLanguage, useT } from "@/lib/useT";
import { formatDate, formatNumber } from "@persistence/i18n";

/** Stroke icons of the app, as path data (lucide). */
export const ICON = {
  back: "m15 18-6-6 6-6",
  down: "m6 9 6 6 6-6",
  right: "m9 18 6-6-6-6",
  close: "M18 6 6 18M6 6l12 12",
  check: "M20 6 9 17l-5-5",
  plus: "M5 12h14M12 5v14",
  swap: "m16 3 4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16",
  pencil: "M12 20h9M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z",
  bin: "M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2",
  timer: "M12 9v4l2 2M9 2h6M20 13a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  play: "m6 3 14 9-14 9Z",
  dumbbell:
    "M14.4 14.4 9.6 9.6M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829ZM6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829Z",
  cog: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z",
} as const;

/** What every screen writes with: text, numbers and dates in the language on screen. */
export function useScreenText() {
  const t = useT();
  const language = useLanguage();
  return {
    t,
    n: (value: number, options?: Intl.NumberFormatOptions) =>
      formatNumber(value, language, options),
    /** A day of December 2026, the month every picture is set in. */
    day: (day: number, options: Intl.DateTimeFormatOptions) =>
      formatDate(new Date(2026, 11, day), language, options),
  };
}

/** The four people in every Train Together picture. Made up. */
export const PEOPLE = {
  alex: { initials: "AK", name: "Alex", color: "#22d3ee" },
  jo: { initials: "JH", name: "Jo", color: "#60a5fa" },
  sam: { initials: "SP", name: "Sam", color: "#34d399" },
  jade: { initials: "JM", name: "Jade", color: "#f5c518" },
} as const;
export type Person = keyof typeof PEOPLE;

/** The coach website's picture. Made up too. */
export const COACHING = {
  coach: { initials: "EH", name: "Ellie Hart" },
  client: { initials: "SP", name: "Sam Patel" },
} as const;
