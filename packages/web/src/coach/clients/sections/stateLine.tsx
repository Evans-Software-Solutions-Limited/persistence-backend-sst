import { t } from "@persistence/i18n";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { SectionLine, type SectionState } from "./parts";

/** The section a line is about; each has its own whole sentences. */
const WHAT = {
  nutrition: "nutrition",
  calories: "calories",
  training: "training",
  records: "records",
  "coach changes": "coachChanges",
  "body data": "bodyData",
  habits: "habits",
  notes: "notes",
  "check-ins": "checkIns",
  photos: "photos",
  measurements: "measurements",
  weight: "weight",
  week: "week",
} as const;

/** PER-159: a section's non-ready states, worded for it; null when ready. */
export function stateLine<T>(
  state: SectionState<T>,
  words: {
    /** "training" → "We couldn't load Sam's training." */
    what: keyof typeof WHAT;
    clientFirst: string;
    /** "Habits are switched off for Sam." */
    off?: string;
    settingsHref?: string;
  },
): ReactNode | null {
  switch (state.kind) {
    case "ready":
      return null;
    case "loading":
      return <SectionLine>{t("common:loadingEllipsis")}</SectionLine>;
    case "off":
      return (
        <SectionLine
          action={
            words.settingsHref ? (
              <Link className="lk" to={words.settingsHref}>
                {t("webCoach:overview.settings")}
              </Link>
            ) : undefined
          }
        >
          {words.off}
        </SectionLine>
      );
    case "notShared":
      return (
        <SectionLine>
          {t("webCoach:overview.notShared", { name: words.clientFirst })}
        </SectionLine>
      );
    case "error":
      return (
        <SectionLine
          action={
            <button type="button" className="lk" onClick={state.retry}>
              {t("common:retry")}
            </button>
          }
        >
          {state.offline
            ? t(`webCoach:overview.offline.${WHAT[words.what]}`, {
                name: words.clientFirst,
              })
            : t(`webCoach:overview.loadFailed.${WHAT[words.what]}`, {
                name: words.clientFirst,
              })}
        </SectionLine>
      );
  }
}
