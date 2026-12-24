import { t, translator } from "@persistence/i18n";
import type { SharingArea, SharingAreas } from "@/domain/models/sharingAreas";

/**
 * PER-193 / PER-225 (C3.9a, C3.9b): the coach's "What Sam shares with you"
 * rows, in the board's order. Five areas: Habits and steps isn't on the
 * board. Listed here rather than derived from the athlete's rows in
 * `sharingAreas.ts` (PER-212 owns that file), so the Sleep row stays on the
 * coach's list whatever the athlete's release flag says. PER-239 PR 2: Sleep
 * reads Shared once the athlete ticks it under the v2 consent copy.
 */
export const COACH_SHARE_ROWS: readonly {
  area: SharingArea;
  label: string;
}[] = [
  {
    area: "workouts",
    get label() {
      return t("coach:share.workouts");
    },
  },
  {
    area: "food",
    get label() {
      return t("coach:share.food");
    },
  },
  {
    area: "body",
    get label() {
      return t("coach:share.body");
    },
  },
  {
    area: "photos",
    get label() {
      return t("coach:share.photos");
    },
  },
  {
    area: "sleep",
    get label() {
      return t("coach:share.sleep");
    },
  },
];

/**
 * The server's refusal for an area the client hasn't shared. It is compared,
 * never shown: screens use `notSharedLine` (PER-246).
 */
export const NOT_SHARED = translator("en")("coach:words.notShared");

/** "Not shared. Only Sam can change this, from Train › Plan." */
export function notSharedLine(clientFirst: string): string {
  return t("coach:share.notSharedLine", { name: clientFirst });
}

/** How many of the coach's five rows are shared ("4 of 5 shared"). */
export function sharedCount(sharing: SharingAreas): number {
  return COACH_SHARE_ROWS.filter((r) => sharing[r.area]).length;
}
