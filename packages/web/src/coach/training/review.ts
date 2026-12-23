import { currentLanguage, t } from "@persistence/i18n";
import { displayLocale, fixedNumber } from "@/lib/locale";
import type {
  MuscleGroup,
  PrHit,
  StrengthRow,
  TrainingReview,
  WorkedRow,
} from "./types";

/**
 * PER-142: what the coach's muscle sections show, worked out from the
 * training review (canvas C3, C3.1, C8; notes cn11 / n31 "MUSCLE MAP").
 * Pure, so every rule is tested without a screen.
 */

/** Canvas colours: coach violet shades, gold for a PR, the idle body. */
export const MAP_COLORS = {
  violet: "167,139,250",
  gold: "#f5c518",
  green: "#34d399",
  red: "#f87171",
  flat: "#5c5c68",
  idle: "#2d3243",
  head: "#1a1d29",
  stroke: "#0a0b12",
} as const;

/** Level 1–4 is violet at 25 / 50 / 75 / 100 % (canvas `n3b_shade`). */
export const violet = (level: 1 | 2 | 3 | 4) =>
  `rgba(${MAP_COLORS.violet},${level / 4})`;

/** Display group → body-map regions (the You page's mapping). */
export const GROUP_SLUGS: Record<MuscleGroup, readonly string[]> = {
  back: ["upper-back", "lower-back", "trapezius"],
  quads: ["quadriceps"],
  chest: ["chest"],
  shoulders: ["deltoids"],
  glutes: ["gluteal", "adductors"],
  arms: ["biceps", "triceps"],
  hamstrings: ["hamstring"],
  core: ["abs", "obliques"],
  calves: ["calves"],
  forearms: ["forearm"],
};

const MUSCLE_KEYS = {
  back: "webCoach:training.muscleBack",
  quads: "webCoach:training.muscleQuads",
  chest: "webCoach:training.muscleChest",
  shoulders: "webCoach:training.muscleShoulders",
  glutes: "webCoach:training.muscleGlutes",
  arms: "webCoach:training.muscleArms",
  hamstrings: "webCoach:training.muscleHamstrings",
  core: "webCoach:training.muscleCore",
  calves: "webCoach:training.muscleCalves",
  forearms: "webCoach:training.muscleForearms",
} as const satisfies Record<MuscleGroup, string>;

export const muscleLabel = (muscle: MuscleGroup): string =>
  t(MUSCLE_KEYS[muscle]);

/** A worked row's name: the server's label is English. */
export const workedName = (r: Pick<WorkedRow, "muscle" | "label">): string =>
  currentLanguage() === "en" ? r.label : muscleLabel(r.muscle);

/** How many muscle rows each place shows before "+N more" (per board). */
export const TOP_ROWS = { overview: 3, training: 5, row: 4 } as const;

/** The first `n` rows, and how many "+N more" hides. */
export function topRows(worked: readonly WorkedRow[], n: number) {
  return { shown: worked.slice(0, n), more: worked.slice(n) };
}

const num = (n: number) =>
  n.toLocaleString(displayLocale("en-GB"), { maximumFractionDigits: 1 });

/** "6.4 t", "850 kg", or "bodyweight" when no weight was lifted. */
export function liftedText(kg: number): string {
  if (!(kg > 0)) return t("webCoach:training.bodyweight");
  if (kg < 1000) return `${Math.round(kg)} kg`;
  return `${fixedNumber(kg / 1000, 1)} t`;
}

/** "14 sets", "1 set". */
export const setsText = (n: number) =>
  t("webCoach:training.sets", { count: n });

/** Worked fill per region: gold for a PR, else violet by level. */
export function workedFills(
  worked: readonly WorkedRow[],
): Record<string, string> {
  const fills: Record<string, string> = {};
  for (const r of worked) {
    if (r.level === 0 && !r.pr) continue;
    const fill = r.pr ? MAP_COLORS.gold : violet(r.level || 1);
    for (const slug of GROUP_SLUGS[r.muscle]) fills[slug] = fill;
  }
  return fills;
}

export type StrengthTone = "record" | "up" | "down" | "flat";

/**
 * Note cn11: gold = a record this week; green = stronger (≥ +1.5 %);
 * red = weaker (≤ −1.5 %); grey = no change (or only one workout).
 */
export function strengthTone(r: StrengthRow): StrengthTone {
  if (r.record) return "record";
  if (r.change1RmPct == null) return "flat";
  if (r.change1RmPct >= 1.5) return "up";
  if (r.change1RmPct <= -1.5) return "down";
  return "flat";
}

export const TONE_COLOR: Record<StrengthTone, string> = {
  record: MAP_COLORS.gold,
  up: MAP_COLORS.green,
  down: MAP_COLORS.red,
  flat: MAP_COLORS.flat,
};

/** Strength fill per region, by tone. */
export function strengthFills(
  strength: readonly StrengthRow[],
): Record<string, string> {
  const fills: Record<string, string> = {};
  for (const r of strength)
    for (const slug of GROUP_SLUGS[r.muscle])
      fills[slug] = TONE_COLOR[strengthTone(r)];
  return fills;
}

/** "+4.2%", "−2.0%", "0.0%"; "–" with only one workout to go on. */
export function changeText(pct: number | null): string {
  if (pct == null) return "–";
  const abs = t("webCoach:training.percent", {
    value: fixedNumber(Math.abs(pct), 1),
  });
  if (pct > 0) return `+${abs}`;
  if (pct < 0) return `−${abs}`;
  return abs;
}

/** "Barbell back squat · 142.5 kg" (the lift and its best e1RM). */
export function liftText(r: StrengthRow): string {
  return r.oneRepMaxKg != null
    ? `${r.lift} · ${num(r.oneRepMaxKg)} kg`
    : r.lift;
}

/** Strongest record type first, as the PR-of-the-week tie-break orders them. */
const RECORD_ORDER = [
  "1rm",
  "3rm",
  "5rm",
  "10rm",
  "max_weight",
  "max_volume",
  "max_reps",
  "best_time",
  "longest_distance",
];
const rank = (t: string) => {
  const i = RECORD_ORDER.indexOf(t);
  return i < 0 ? RECORD_ORDER.length : i;
};

/**
 * One card per lift (a set can earn several record types), newest lift
 * first, each showing its strongest record.
 */
export function prCards(prs: readonly PrHit[]): PrHit[] {
  const best = new Map<string, PrHit>();
  for (const p of prs) {
    const kept = best.get(p.exerciseId);
    if (!kept || rank(p.recordType) < rank(kept.recordType))
      best.set(p.exerciseId, p);
  }
  const order = [...new Set(prs.map((p) => p.exerciseId))];
  return order.map((id) => best.get(id)!);
}

const REP_MAX: Record<string, number> = { "3rm": 3, "5rm": 5, "10rm": 10 };

function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

/** "142.5 kg × 3", "160 kg", "15 reps", "1:05", "2,000 m". */
export function recordResult(type: string, value: number): string {
  switch (type) {
    case "max_reps":
      return t("webCoach:training.reps", { count: Math.round(value) });
    case "best_time":
      return clock(value);
    case "longest_distance":
      return `${num(value)} m`;
    case "max_volume":
      return `${Math.round(value).toLocaleString(displayLocale("en-GB"))} kg`;
    default: {
      const reps = REP_MAX[type];
      return reps ? `${num(value)} kg × ${reps}` : `${num(value)} kg`;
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

/** "Quads · glutes". */
export function musclesText(muscles: readonly MuscleGroup[]): string {
  // English names only the first in full; German nouns all take a capital.
  const en = currentLanguage() === "en";
  return muscles.map((m, i) => (en && i > 0 ? m : muscleLabel(m))).join(" · ");
}

function listNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return t("webCoach:training.listAnd", {
    first: names.slice(0, -1).join(", "),
    last: names[names.length - 1],
  });
}

/**
 * The map's one label (canvas): "Muscles hit in the last 7 days. Most: quads
 * 14 sets, back 13, chest 12. Gold: PRs on Squat and Hip thrust."
 */
export function workedLabel(review: TrainingReview): string {
  if (review.worked.length === 0) return t("webCoach:training.noneWorked");
  // German nouns keep their capital.
  const inline = (r: WorkedRow) =>
    currentLanguage() === "en" ? r.label.toLowerCase() : workedName(r);
  const most = review.worked
    .slice(0, 3)
    .map((r, i) =>
      i === 0
        ? `${inline(r)} ${setsText(r.hardSets)}`
        : `${inline(r)} ${r.hardSets}`,
    )
    .join(", ");
  const prs = prCards(review.prsHit).map((p) => p.exerciseName);
  const label = t("webCoach:training.workedLabel", { most });
  return prs.length
    ? `${label} ${t("webCoach:training.goldPrs", { names: listNames(prs) })}`
    : label;
}

/** The Strength map's label, one clause per group. */
export function strengthLabel(strength: readonly StrengthRow[]): string {
  if (strength.length === 0) return t("webCoach:training.noLifts");
  const rows = strength
    .map((r) => {
      const row = `${muscleLabel(r.muscle)} ${changeText(r.change1RmPct)}`;
      return r.record ? t("webCoach:training.labelRecord", { row }) : row;
    })
    .join("; ");
  return t("webCoach:training.strengthLabel", { rows });
}
