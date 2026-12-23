/**
 * PER-142 (APP-H2): what the coach's muscle sections show on iPhone (canvas
 * C3c Overview, C3.1c Training, C3.1e drawer, C8c expanded row; notes cn11 /
 * n31 "MUSCLE MAP"), worked out from the training review. Pure, so every
 * rule is tested without a screen. The web coach screens follow the same
 * rules (`packages/web/src/coach/training/review.ts`).
 */

import { currentLanguage, t } from "@persistence/i18n";
import type { MuscleDisplayGroup } from "@persistence/training-metrics";
import type {
  CoachPrHit,
  CoachStrengthRow,
  CoachTrainingReview,
  CoachWorkedRow,
} from "@/domain/models/coachTrainingReview";
import { RECORD_TYPES, type RecordType } from "@/domain/models/record";
import { GROUP_SLUGS } from "./youPage";
import type { BodyMapSlug } from "./workoutSummary";
import { displayLocale, fixedNumber } from "@/shared/utils/locale";
import { listOf } from "./coachCalendar.service";

/** Canvas colours: coach violet, gold for a PR, green / red / grey change. */
export const REVIEW_COLORS = {
  violet: "167,139,250",
  gold: "#F5C518",
  green: "#34D399",
  red: "#F87171",
  flat: "#5C5C68",
} as const;

/** Level 1–4 is violet at 25 / 50 / 75 / 100 % (canvas `n3b_shade`). */
export const violetShade = (level: 1 | 2 | 3 | 4) =>
  `rgba(${REVIEW_COLORS.violet},${level / 4})`;

/** The four violet steps, as the body map's shade palette. */
export const VIOLET_SHADES = [1, 2, 3, 4].map((l) =>
  violetShade(l as 1 | 2 | 3 | 4),
);

/** How many muscle rows each iPhone board shows before "+N more". */
export const TOP_ROWS = { overview: 5, training: 4, row: 3 } as const;

export type MusclesPlace = keyof typeof TOP_ROWS;

/** The first `n` rows, and the rest that "+N more" opens. */
export function topRows(worked: readonly CoachWorkedRow[], n: number) {
  return { shown: worked.slice(0, n), more: worked.slice(n) };
}

/** "14 sets", "1 set". */
export const setsText = (n: number) => t("coach:words.sets", { count: n });

/** "Quads": a muscle group's name, in the language on screen. */
export const muscleName = (group: MuscleDisplayGroup) =>
  t(`coach:muscles.group.${group}`);

const num = (n: number) =>
  n.toLocaleString(displayLocale("en-GB"), { maximumFractionDigits: 1 });

const LB_PER_KG = 1 / 0.45359237;

/**
 * Weight lifted: "6.4 t" (or "850 kg") metric, "14,110 lb" imperial, and
 * "bodyweight" when nothing was lifted.
 */
export function liftedText(kg: number, unit: "kg" | "lb" = "kg"): string {
  if (!(kg > 0)) return t("coach:muscles.bodyweight");
  if (unit === "lb")
    return `${Math.round(kg * LB_PER_KG).toLocaleString(displayLocale("en-GB"))} lb`;
  if (kg < 1000) return `${Math.round(kg)} kg`;
  return `${fixedNumber(kg / 1000, 1)} t`;
}

/** A weight in the coach's unit: "142.5 kg", "314.2 lb". */
export function weightText(kg: number, unit: "kg" | "lb" = "kg"): string {
  const v = unit === "lb" ? Math.round(kg * LB_PER_KG * 10) / 10 : kg;
  return `${num(v)} ${unit}`;
}

/** A shaded region on the map; `fill` overrides the shade (gold, tones). */
export type ReviewRegion = {
  slug: BodyMapSlug;
  intensity: 1 | 2 | 3 | 4;
  fill?: string;
};

/** Worked: violet by level, gold where a PR this week trains the muscle. */
export function workedRegions(
  worked: readonly CoachWorkedRow[],
): ReviewRegion[] {
  const regions: ReviewRegion[] = [];
  for (const r of worked) {
    if (r.level === 0 && !r.pr) continue;
    const intensity = (r.level || 1) as 1 | 2 | 3 | 4;
    for (const slug of GROUP_SLUGS[r.muscle])
      regions.push(
        r.pr
          ? { slug, intensity, fill: REVIEW_COLORS.gold }
          : { slug, intensity },
      );
  }
  return regions;
}

export type StrengthTone = "record" | "up" | "down" | "flat";

/**
 * Note cn11: gold = a record this week; green = stronger (≥ +1.5 %);
 * red = weaker (≤ −1.5 %); grey = no change (or only one workout).
 */
export function strengthTone(r: CoachStrengthRow): StrengthTone {
  if (r.record) return "record";
  if (r.change1RmPct == null) return "flat";
  if (r.change1RmPct >= 1.5) return "up";
  if (r.change1RmPct <= -1.5) return "down";
  return "flat";
}

export const TONE_COLOR: Record<StrengthTone, string> = {
  record: REVIEW_COLORS.gold,
  up: REVIEW_COLORS.green,
  down: REVIEW_COLORS.red,
  flat: REVIEW_COLORS.flat,
};

/** Strength: each group's regions in its tone's colour. */
export function strengthRegions(
  strength: readonly CoachStrengthRow[],
): ReviewRegion[] {
  return strength.flatMap((r) =>
    GROUP_SLUGS[r.muscle].map((slug) => ({
      slug,
      intensity: 4 as const,
      fill: TONE_COLOR[strengthTone(r)],
    })),
  );
}

/** "+4.2%", "−2.0%", "0.0%"; "–" with only one workout to go on. */
export function changeText(pct: number | null): string {
  if (pct == null) return "–";
  const abs = fixedNumber(Math.abs(pct), 1);
  if (pct > 0) return `+${abs}%`;
  if (pct < 0) return `−${abs}%`;
  return `${abs}%`;
}

/** "Barbell back squat · 142.5 kg" (the lift and its best e1RM). */
export function liftText(
  r: CoachStrengthRow,
  unit: "kg" | "lb" = "kg",
): string {
  return r.oneRepMaxKg != null
    ? `${r.lift} · ${weightText(r.oneRepMaxKg, unit)}`
    : r.lift;
}

const rank = (t: RecordType) => {
  const i = RECORD_TYPES.indexOf(t);
  return i < 0 ? RECORD_TYPES.length : i;
};

/**
 * One card per lift (a set can earn several record types), newest lift
 * first, each showing its strongest record.
 */
export function prCards(prs: readonly CoachPrHit[]): CoachPrHit[] {
  const best = new Map<string, CoachPrHit>();
  for (const p of prs) {
    const kept = best.get(p.exerciseId);
    if (!kept || rank(p.recordType) < rank(kept.recordType))
      best.set(p.exerciseId, p);
  }
  return [...new Set(prs.map((p) => p.exerciseId))].map((id) => best.get(id)!);
}

const REP_MAX: Partial<Record<RecordType, number>> = {
  "3rm": 3,
  "5rm": 5,
  "10rm": 10,
};

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** "142.5 kg × 3", "160 kg", "15 reps", "1:05", "2,000 m". */
export function recordResult(
  type: RecordType,
  value: number,
  unit: "kg" | "lb" = "kg",
): string {
  switch (type) {
    case "max_reps":
      return t("coach:muscles.reps", { number: Math.round(value) });
    case "best_time":
      return clock(value);
    case "longest_distance":
      return `${num(value)} m`;
    case "max_volume": {
      const v = unit === "lb" ? value * LB_PER_KG : value;
      return `${Math.round(v).toLocaleString(displayLocale("en-GB"))} ${unit}`;
    }
    default: {
      const reps = REP_MAX[type];
      const w = weightText(value, unit);
      return reps ? `${w} × ${reps}` : w;
    }
  }
}

/** "Tue 21 Oct", on the client's own calendar. */
export function prDate(iso: string, timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "short",
  };
  const d = new Date(iso);
  try {
    return d.toLocaleDateString(displayLocale("en-GB"), { ...opts, timeZone });
  } catch {
    return d.toLocaleDateString(displayLocale("en-GB"), opts);
  }
}

/** A muscle inside a sentence: lower case in English, a noun in German. */
function midSentence(group: MuscleDisplayGroup): string {
  const name = muscleName(group);
  return currentLanguage() === "en" ? name.toLowerCase() : name;
}

/** "Quads · glutes". */
export function musclesText(muscles: readonly MuscleDisplayGroup[]): string {
  return muscles
    .map((m, i) => (i === 0 ? muscleName(m) : midSentence(m)))
    .join(" · ");
}

/**
 * The map's one label (canvas): "Muscles hit in the last 7 days. Most: quads
 * 14 sets, back 13, chest 12. Gold: PRs on Squat and Hip thrust."
 */
export function workedLabel(review: CoachTrainingReview): string {
  if (review.worked.length === 0) return t("coach:muscles.none");
  const most = review.worked
    .slice(0, 3)
    .map((r, i) =>
      i === 0
        ? `${midSentence(r.muscle)} ${setsText(r.hardSets)}`
        : `${midSentence(r.muscle)} ${r.hardSets}`,
    )
    .join(", ");
  const prs = prCards(review.prsHit).map((p) => p.exerciseName);
  return prs.length
    ? t("coach:muscles.mostGold", { most, lifts: listOf(prs) })
    : t("coach:muscles.most", { most });
}

/** The Strength map's label, one clause per group. */
export function strengthLabel(strength: readonly CoachStrengthRow[]): string {
  if (strength.length === 0) return t("coach:muscles.noLifts");
  const rows = strength
    .map((r) => {
      const row = `${muscleName(r.muscle)} ${changeText(r.change1RmPct)}`;
      return r.record ? t("coach:muscles.rowRecord", { row }) : row;
    })
    .join("; ");
  return t("coach:muscles.strengthLabel", { rows });
}

/** The drawer's subtitle (C3.1e): "Sam · 4 sessions · 18.6 t lifted". */
export function drawerSubtitle(
  first: string,
  review: CoachTrainingReview,
  unit: "kg" | "lb" = "kg",
): string {
  const n = review.totals.workouts;
  return [
    first,
    t("coach:muscles.sessions", { count: n }),
    review.totals.volumeKg > 0
      ? t("coach:muscles.lifted", {
          weight: liftedText(review.totals.volumeKg, unit),
        })
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Wall-clock "09:14" for an "as of" line. */
export function asOfTime(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}
