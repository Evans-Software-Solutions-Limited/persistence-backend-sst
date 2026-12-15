import type { CoachPhotosDenial } from "@/domain/models/coachProgressPhotos";
import type {
  ProgressPhoto,
  ProgressPhotoPose,
  ProgressPhotoSet,
} from "@/domain/models/progressPhotos";

/** PER-138: pure helpers for the coach's Photos tab and compare (C3.4). */

/**
 * The server's 403 codes, as the state the tab shows. `account_deleted` is
 * left out on purpose: it means the coach's own account is pending deletion
 * ("Restore it to continue coaching"), not that coaching ended, so it is a
 * plain failure and the cached photos stay.
 */
const DENIALS: Record<string, CoachPhotosDenial> = {
  photos_off: "photos_off",
  photo_sharing_not_granted: "not_shared",
  not_your_client: "ended",
};

/** A 403 body's `code` as a denial, or undefined for any other answer. */
export function denialFromResponse(
  status: number,
  code: unknown,
): CoachPhotosDenial | undefined {
  if (status !== 403 || typeof code !== "string") return undefined;
  return DENIALS[code];
}

function dayNumber(takenOn: string): number {
  const [y, m, d] = takenOn.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000;
}

/** Whole days from `a` to `b` (both `YYYY-MM-DD`). */
export function daysBetween(a: string, b: string): number {
  return Math.round(dayNumber(b) - dayNumber(a));
}

/** Ready sets, newest first (by date, then by when they were added). */
export function coachSetsNewestFirst(
  sets: readonly ProgressPhotoSet[],
): ProgressPhotoSet[] {
  return sets
    .filter((s) => s.status === "ready")
    .sort((a, b) =>
      a.takenOn === b.takenOn
        ? b.createdAt.localeCompare(a.createdAt)
        : b.takenOn.localeCompare(a.takenOn),
    );
}

export function photoForPose(
  set: ProgressPhotoSet | null | undefined,
  pose: ProgressPhotoPose,
): ProgressPhoto | null {
  return set?.photos.find((p) => p.pose === pose) ?? null;
}

/**
 * The compared sets as placed on screen, [left, right] (Brad, 15 Dec: tap
 * a side to choose what goes there, and swap). Ids no longer listed (a set
 * deleted since) or a pair of one set fall back to the default: the first
 * set on the left, the latest on the right. `sets` is newest first.
 */
export function placedComparePair<T extends { id: string }>(
  sets: readonly T[],
  pair: readonly [string, string] | null,
): [T, T] | null {
  if (sets.length < 2) return null;
  const find = (id: string) => sets.find((s) => s.id === id);
  const left = pair ? find(pair[0]) : undefined;
  const right = pair ? find(pair[1]) : undefined;
  if (left && right && left.id !== right.id) return [left, right];
  return [sets[sets.length - 1]!, sets[0]!];
}

/**
 * Put `id` on one side. Choosing the date the other side shows swaps the
 * two, so no choice is ever a do-nothing tap.
 */
export function pickCompareSide(
  pair: readonly [string, string],
  side: "left" | "right",
  id: string,
): [string, string] {
  const [left, right] = pair;
  if (side === "left") return id === right ? [right, left] : [id, right];
  return id === left ? [right, left] : [left, id];
}

/** The two sets oldest first (for the strip's "from → to"). */
export function chronological<T extends { takenOn: string }>(
  a: T,
  b: T,
): [T, T] {
  return a.takenOn <= b.takenOn ? [a, b] : [b, a];
}

export type CompareStrip = {
  weight: { from: string; to: string };
  bodyFat: { from: string; to: string };
  apart: { value: string; unit: "wk" | "d" };
};

/**
 * The strip under the compare (canvas "80.2 →82.4 · Weight kg"): weight in
 * the coach's unit, body fat, and weeks apart (days under a week).
 */
/** What the strip reads from a set (a coach's set, or the athlete's own). */
export type CompareStripSource = {
  takenOn: string;
  weight: { kg: number } | null;
  bodyFat: { percentage: number } | null;
};

export function compareStrip(
  older: CompareStripSource,
  newer: CompareStripSource,
  toUnit: (kg: number) => number = (kg) => kg,
): CompareStrip {
  const days = Math.abs(daysBetween(older.takenOn, newer.takenOn));
  const weight = (s: CompareStripSource) =>
    s.weight ? toUnit(s.weight.kg).toFixed(1) : "–";
  const fat = (s: CompareStripSource) =>
    s.bodyFat ? s.bodyFat.percentage.toFixed(1) : "–";
  return {
    weight: { from: weight(older), to: weight(newer) },
    bodyFat: { from: fat(older), to: fat(newer) },
    apart:
      days < 7
        ? { value: String(days), unit: "d" }
        : { value: String(Math.round(days / 7)), unit: "wk" },
  };
}
