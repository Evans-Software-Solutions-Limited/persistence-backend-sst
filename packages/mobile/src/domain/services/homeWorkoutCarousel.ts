import { currentLanguage, t } from "@persistence/i18n";
import type { Workout } from "@/domain/models/workout";
import type { TodaysTrainingItem } from "@/domain/models/progress";
import { displayLocale } from "@/shared/utils/locale";
import { weekdayName } from "./coachCalendar.service";

export const HOME_CAROUSEL_LIMIT = 4;

export type HomeCarouselWorkout = {
  id: string;
  title: string;
  mins: Workout["estimatedDurationMinutes"];
  sub: string;
  chips: string[];
  /** Draws the violet "Coach assigned" pill. */
  coachAssigned: boolean;
};

type CarouselSource = Pick<
  Workout,
  "id" | "name" | "estimatedDurationMinutes" | "variationKind"
> & { exercises?: readonly unknown[] };

/** How often a workout was done, and when it was last. */
export type WorkoutUse = { count: number; lastAt: string | null };

/** A coach's programme and its open workouts, Next first. */
export type HomePlan = {
  programmeName: string;
  order: readonly TodaysTrainingItem[];
};

const exercisesLabel = (w: CarouselSource) => {
  const n = w.exercises?.length ?? 0;
  return n === 0 ? null : t("train:count.exercises", { count: n });
};

const join = (...parts: (string | null)[]) =>
  parts.filter((part) => part !== null).join(" · ");

/** "Used 12 times · last Mon"; the day only within the past week. */
export function usedLine(use: WorkoutUse, now: Date): string {
  const times =
    use.count === 1
      ? t("train:home.carousel.usedOnce")
      : t("train:home.carousel.usedTimes", { number: use.count });
  const last = use.lastAt ? new Date(use.lastAt) : null;
  if (!last || Number.isNaN(last.getTime())) return times;
  const midnight = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(last)) / 86_400_000);
  if (days < 0 || days >= 7) return times;
  if (days === 0) return t("train:home.carousel.lastToday", { times });
  const day =
    currentLanguage() === "en"
      ? weekdayName(last)
      : last.toLocaleDateString(displayLocale(), { weekday: "short" });
  return t("train:home.carousel.lastDay", { times, day });
}

/** The person's own workouts, most used first; equal use keeps list order. */
export function byMostUsed<T extends { id: string }>(
  workouts: readonly T[],
  use: ReadonlyMap<string, WorkoutUse>,
): T[] {
  return [...workouts].sort(
    (a, b) => (use.get(b.id)?.count ?? 0) - (use.get(a.id)?.count ?? 0),
  );
}

/**
 * Home's Workouts carousel (PER-247, canvas H1 to H5): what a coach assigned
 * (their programme's Next first), then the person's own, most used first.
 * Templates show only when there is neither, and only while the "Show
 * template workouts" preference is on. Loadout variations are dropped
 * without Loadout access and a workout is listed once.
 */
export function homeCarouselWorkouts(input: {
  mine: readonly CarouselSource[];
  assigned: readonly CarouselSource[];
  templates: readonly CarouselSource[];
  showTemplates: boolean;
  loadoutAllowed: boolean;
  use?: ReadonlyMap<string, WorkoutUse>;
  plans?: readonly HomePlan[];
  now?: Date;
  limit?: number;
}): HomeCarouselWorkout[] {
  const use = input.use ?? new Map<string, WorkoutUse>();
  const plans = input.plans ?? [];
  const now = input.now ?? new Date();
  const seen = new Set<string>();
  const open = (list: readonly CarouselSource[]) =>
    list.filter((w) => {
      if (!input.loadoutAllowed && w.variationKind === "loadout") return false;
      if (seen.has(w.id)) return false;
      seen.add(w.id);
      return true;
    });

  // Where a workout first comes up in a coach's programme: 0 is Next.
  const planned = (id: string) => {
    for (const plan of plans) {
      const at = plan.order.findIndex((row) => row.workoutId === id);
      if (at >= 0) return { at, name: plan.programmeName };
    }
    return null;
  };
  const rank = (id: string) => planned(id)?.at ?? Number.MAX_SAFE_INTEGER;

  const assigned = open(input.assigned)
    .sort((a, b) => rank(a.id) - rank(b.id))
    .map((w): HomeCarouselWorkout => {
      const plan = planned(w.id);
      return {
        id: w.id,
        title: w.name,
        mins: w.estimatedDurationMinutes,
        sub: join(
          plan
            ? plan.at === 0
              ? t("train:home.carousel.nextIn", { name: plan.name })
              : plan.name
            : null,
          exercisesLabel(w),
        ),
        chips: [],
        coachAssigned: true,
      };
    });

  const mine = byMostUsed(open(input.mine), use).map(
    (w, i): HomeCarouselWorkout => {
      const used = use.get(w.id);
      const label = exercisesLabel(w);
      return {
        id: w.id,
        title: w.name,
        mins: w.estimatedDurationMinutes,
        sub: !used?.count
          ? (label ?? "")
          : assigned.length > 0 && i === 0
            ? join(t("train:home.carousel.yourMostUsed"), label)
            : usedLine(used, now),
        // H4 marks the top two; beside coach work (H1) the line says it.
        chips:
          used?.count && assigned.length === 0 && i < 2
            ? [t("train:home.carousel.mostUsed")]
            : [],
        coachAssigned: false,
      };
    },
  );

  const own = [...assigned, ...mine];
  const items =
    own.length > 0 || !input.showTemplates
      ? own
      : open(input.templates).map((w) => ({
          id: w.id,
          title: w.name,
          mins: w.estimatedDurationMinutes,
          sub: join(t("train:home.carousel.template"), exercisesLabel(w)),
          chips: [t("train:home.carousel.template")],
          coachAssigned: false,
        }));
  return items.slice(0, input.limit ?? HOME_CAROUSEL_LIMIT);
}
