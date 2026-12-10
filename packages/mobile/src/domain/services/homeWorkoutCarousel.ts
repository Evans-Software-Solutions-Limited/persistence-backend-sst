import type { Workout } from "@/domain/models/workout";

export const HOME_CAROUSEL_LIMIT = 8;

export type HomeCarouselWorkout = {
  id: string;
  title: string;
  mins: Workout["estimatedDurationMinutes"];
  sub: string;
  chips: string[];
};

type CarouselSource = Pick<
  Workout,
  "id" | "name" | "estimatedDurationMinutes" | "description" | "variationKind"
>;

/**
 * Home "Your workouts" carousel items: the user's own workouts, then those a
 * coach assigned, then the public templates (only while the user's "Show
 * template workouts" preference is on). A new account has no workouts of its
 * own, so without the templates the section was empty for them. Loadout
 * variations are dropped without Loadout access, duplicates are listed once,
 * and the list is capped for the carousel.
 */
export function homeCarouselWorkouts(input: {
  mine: readonly CarouselSource[];
  assigned: readonly CarouselSource[];
  templates: readonly CarouselSource[];
  showTemplates: boolean;
  loadoutAllowed: boolean;
  limit?: number;
}): HomeCarouselWorkout[] {
  const seen = new Set<string>();
  const items: HomeCarouselWorkout[] = [];
  const groups: [readonly CarouselSource[], string[]][] = [
    [input.mine, []],
    [input.assigned, ["From your coach"]],
    [input.showTemplates ? input.templates : [], ["Template"]],
  ];
  for (const [workouts, chips] of groups) {
    for (const w of workouts) {
      if (!input.loadoutAllowed && w.variationKind === "loadout") continue;
      if (seen.has(w.id)) continue;
      seen.add(w.id);
      items.push({
        id: w.id,
        title: w.name,
        mins: w.estimatedDurationMinutes,
        sub: w.description ?? "",
        chips,
      });
    }
  }
  return items.slice(0, input.limit ?? HOME_CAROUSEL_LIMIT);
}
