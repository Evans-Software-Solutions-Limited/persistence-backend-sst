import { t } from "@persistence/i18n";
import { isCoachApiError } from "../api/coachApi";
import type { SharingAreas } from "../api/types";

export type { SharingAreas };

/**
 * PER-225 (C3.9a) and PER-212: what the athlete lets this coach see, per
 * area. The server sends it as `sharing` on the Client Detail read and the
 * adherence report; only the athlete can change it, from their Coach tab.
 */
export type SharingArea = keyof SharingAreas;

/**
 * The C3.9a rows, in the board's order: five areas. Habits and steps isn't
 * on the board; a refused habits read still says "Not shared".
 */
export const SHARE_ROWS: readonly { area: SharingArea; label: string }[] = [
  {
    area: "workouts",
    get label() {
      return t("webCoachTools:sharing.workouts");
    },
  },
  {
    area: "food",
    get label() {
      return t("webCoachTools:sharing.food");
    },
  },
  {
    area: "body",
    get label() {
      return t("webCoachTools:sharing.body");
    },
  },
  {
    area: "photos",
    get label() {
      return t("webCoachTools:say.progressPhotos");
    },
  },
  {
    area: "sleep",
    get label() {
      return t("webCoachTools:sharing.sleep");
    },
  },
];

export const notShared = () => t("webCoachTools:say.notShared");

/** How many of the five rows are shared ("4 of 5 shared"). */
export function sharedCount(sharing: SharingAreas): number {
  return SHARE_ROWS.filter((r) => sharing[r.area]).length;
}

/** True only when the athlete is known to have switched this area off. */
export function areaOff(
  sharing: SharingAreas | null | undefined,
  area: SharingArea,
): boolean {
  return sharing?.[area] === false;
}

/** The server refused a single-area read: 403 `not_shared`. */
export function isNotShared(e: unknown): boolean {
  return isCoachApiError(e) && e.status === 403 && e.code === "not_shared";
}

/** "Only Sam can change this, from Train › Plan." */
export function onlyTheyCanChange(clientFirst: string): string {
  return t("webCoachTools:sharing.onlyTheyCanChange", { name: clientFirst });
}
