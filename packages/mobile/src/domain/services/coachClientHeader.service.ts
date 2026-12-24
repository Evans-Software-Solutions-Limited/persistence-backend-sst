import { t } from "@persistence/i18n";
import type { ClientDetailThisWeek } from "@/domain/models/clientDetail";
import type { FormResponse } from "@/domain/models/coachForms";
import type { BodyTrendPoint } from "@/domain/models/progress";
import type { SharingAreas } from "@/domain/models/sharingAreas";
import type { RosterDelivery } from "@/domain/models/trainerClient";
import { kgToLb, type WeightUnit } from "@/shared/utils/units";
import { displayLocale, plainNumber } from "@/shared/utils/locale";

/**
 * PER-189: the coach's iPhone client header as the canvas draws it.
 *
 * - **C3b (Overview)**: "27 · 181 cm · 82.4 kg · active 2h ago", then the
 *   pills "4 of 4" (green), "WK 6/12" and "In person".
 * - **C3.1b–C3.9b (every other tab)**: a compact line, "Lean bulk · wk 6/12
 *   · 82.4 kg".
 *
 * Pure. Product rules kept over the canvas: "4 of 4" is Training only (this
 * week's workouts done of planned), never a blended score; an area the
 * client hasn't shared (PER-212) leaves its figure out of the header.
 */

export type HeaderPill = {
  key: "training" | "week" | "delivery";
  text: string;
  /** success: green; neutral: grey; trainer: violet; info: blue. */
  tone: "success" | "neutral" | "trainer" | "info";
};

export type ClientHeaderView = {
  /** C3b: "27 · 181 cm · 82.4 kg · active 2h ago"; "" with nothing known. */
  meta: string;
  /** C3.xb: "Lean bulk · wk 6/12 · 82.4 kg"; "" with nothing known. */
  compact: string;
  pills: HeaderPill[];
};

export type ClientHeaderInput = {
  ageYears: number | null;
  heightCm: number | null;
  /** The client's weigh-ins (any order); the latest is shown. */
  trend: readonly BodyTrendPoint[];
  /** Used when the trend has no weigh-in (the goal's "now" weight). */
  fallbackWeightKg: number | null;
  /** The coach's own display unit (PER-98). */
  unit: WeightUnit;
  /** The roster's latest completed session, or null/absent. */
  lastSeenAt: string | null | undefined;
  thisWeek: ClientDetailThisWeek | null;
  programme: { name: string; week: number; totalWeeks: number | null } | null;
  /** The roster's "In person" / "Online" (PER-202), or null/absent. */
  delivery: RosterDelivery | null | undefined;
  /** What the client shares with this coach; absent from older servers. */
  sharing: SharingAreas | null | undefined;
  now: Date;
};

function num(n: number): string {
  return (Math.round(n * 10) / 10).toLocaleString(displayLocale("en-GB"), {
    maximumFractionDigits: 1,
  });
}

/** "active just now", "active 12m ago", "active 2h ago", "active 3d ago". */
export function activeAgo(iso: string, now: Date): string | null {
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) return null;
  const mins = Math.floor((now.getTime() - at) / 60_000);
  if (mins < 1) return t("coach:clientHeader.now");
  if (mins < 60) return t("coach:clientHeader.minutes", { number: mins });
  const hours = Math.floor(mins / 60);
  if (hours < 24) return t("coach:clientHeader.hours", { number: hours });
  const days = Math.floor(hours / 24);
  if (days < 7) return t("coach:clientHeader.days", { number: days });
  return t("coach:clientHeader.weeks", { number: Math.floor(days / 7) });
}

/** The latest weigh-in's kg, by day; null with none. */
export function latestWeightKg(
  trend: readonly BodyTrendPoint[],
): number | null {
  let best: { date: string; kg: number } | null = null;
  for (const p of trend) {
    if (p.weightKg == null) continue;
    if (!best || p.date >= best.date) best = { date: p.date, kg: p.weightKg };
  }
  return best?.kg ?? null;
}

export function clientHeaderView(p: ClientHeaderInput): ClientHeaderView {
  const bodyShared = p.sharing?.body !== false;
  const workoutsShared = p.sharing?.workouts !== false;
  const kg = bodyShared
    ? (latestWeightKg(p.trend) ?? p.fallbackWeightKg)
    : null;
  const weight =
    kg != null ? `${num(p.unit === "lb" ? kgToLb(kg) : kg)} ${p.unit}` : null;
  const active =
    workoutsShared && p.lastSeenAt ? activeAgo(p.lastSeenAt, p.now) : null;

  const meta = [
    p.ageYears != null ? String(p.ageYears) : null,
    p.heightCm != null ? `${plainNumber(p.heightCm)} cm` : null,
    weight,
    active,
  ]
    .filter((s): s is string => s !== null)
    .join(" · ");

  const prog = p.programme;
  const week = prog
    ? prog.totalWeeks != null
      ? t("coach:clientHeader.weekOf", {
          week: prog.week,
          total: prog.totalWeeks,
        })
      : t("coach:clientHeader.week", { week: prog.week })
    : null;
  const compact = [prog?.name ?? null, week, weight]
    .filter((s): s is string => s !== null)
    .join(" · ");

  const pills: HeaderPill[] = [];
  const tw = p.thisWeek;
  if (
    workoutsShared &&
    tw &&
    tw.workoutsPlanned != null &&
    tw.workoutsPlanned > 0
  ) {
    pills.push({
      key: "training",
      text: t("coach:clientHeader.done", {
        done: tw.workoutsCompleted,
        total: tw.workoutsPlanned,
      }),
      tone: tw.workoutsCompleted >= tw.workoutsPlanned ? "success" : "neutral",
    });
  }
  if (prog && prog.totalWeeks != null) {
    pills.push({
      key: "week",
      text: t("coach:clientHeader.weekPill", {
        week: prog.week,
        total: prog.totalWeeks,
      }),
      tone: "trainer",
    });
  }
  if (p.delivery) {
    pills.push({
      key: "delivery",
      text:
        p.delivery === "in_person"
          ? t("coach:kinds.inPerson")
          : t("coach:clientHeader.online"),
      tone: "info",
    });
  }
  return { meta, compact, pills };
}

/** "Check-ins 1": the client's check-ins this coach hasn't reviewed. */
export function checkInsToReview(
  responses: readonly FormResponse[] | null,
): number {
  return (responses ?? []).filter((r) => r.reviewedAt === null).length;
}
