import { View } from "@tamagui/core";
import { QrCode, Settings } from "lucide-react-native";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect } from "react";

import { useTrainSegment } from "@/ui/hooks/useTrainSegment";
import { useClientRelationships } from "@/ui/hooks/useClientRelationships";
import { useGetHome } from "@/ui/hooks/useGetHome";
import { HeaderIconButton, Segmented } from "@/ui/components/foundation";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { ExerciseListContainer } from "@/ui/containers/ExerciseListContainer";
import { WorkoutsListContainer } from "@/ui/containers/WorkoutsListContainer";
import { TrainOverviewContainer } from "@/ui/containers/TrainOverviewContainer";
import { TogetherHubContainer } from "./TogetherHubContainer";
import { GymsSegmentContainer } from "@/ui/containers/GymsSegmentContainer";

/**
 * <TrainHubContainer> — the Train tab hub.
 *
 * Spec: specs/14-navigation/design.md § <TrainHubContainer> — Segmented
 *       composition
 *       specs/14-navigation/requirements.md STORY-005 (AC 5.1, 5.3–5.6)
 *       specs/04-workout-management/requirements.md (revised 2026-06-01)
 *
 * Owns the hub CHROME: the app header ("Train", PER-242) with Together's two
 * icons while that segment is open, and the <Segmented> switcher under it.
 *
 * The list BODIES (WorkoutsListContainer / ExerciseListContainer) are owned by
 * `04-workout-management`.
 *
 * Create flow (04.3): the Exercises body's full-width "Create Exercise"
 * button (like Workouts' "Create Workout" and Gyms' "New gym") pushes the
 * full-screen `/exercises/create` route (revised 2026-06-03 — was a
 * bottom-sheet; the long form needs reliable scroll/keyboard handling, so
 * it's full-screen like the legacy creator + the 04.6 editor).
 */
export function TrainHubContainer() {
  const segment = useTrainSegment((s) => s.segment);
  const setSegment = useTrainSegment((s) => s.setSegment);
  const consumePendingSegment = useTrainSegment((s) => s.consumePendingSegment);

  // Gate the "Training" segment (coach-assigned programme + today's schedule) on
  // the athlete actually having an active human coach. Without one it's an
  // empty, pointless default — so a no-coach athlete leads with Workouts and
  // never sees the tab. The signal is network-only + uncached (`data` starts []
  // with `isLoading` true), so treating "still loading" as "no coach" would
  // yank a coached athlete off Training AND persist that guess (see the effect
  // below). Guard: while loading, keep Training available IFF the athlete is
  // already on it — so a coached athlete on Training is never demoted during the
  // round-trip, while a no-coach athlete already on Workouts sees no Training-tab
  // flash on cold launch. Once resolved, the tab shows strictly on a real coach.
  const { data: activeCoaches, isLoading: coachLoading } =
    useClientRelationships("active");
  const hasCoach = activeCoaches.length > 0;
  // PER-140: a programme a coach assigned to themselves ("Me", C2d) lands in
  // their own Train, so a live programme on the cached Home payload also
  // shows the segment (offline too).
  const hasOwnProgramme = useGetHome().data?.activeProgramme != null;
  const showTraining =
    hasCoach || hasOwnProgramme || (coachLoading && segment === "Training");

  // Coerce a persisted/default "Training" to Workouts for a no-coach athlete.
  // Done in-render (not just via the effect below) so the switcher, title, and
  // body never flash the empty Training overview once we know there's no coach.
  // `!showTraining && segment === "Training"` is only true once the query has
  // RESOLVED with no coach — never mid-load — so a coached athlete is safe.
  const effectiveSegment =
    !showTraining && segment === "Training" ? "Workouts" : segment;

  // Persist the redirect so later launches land on Workouts directly (the
  // in-render coercion above is display-only; this writes it through). Only ever
  // fires on the resolved-no-coach path, per the coercion guard above.
  useEffect(() => {
    if (effectiveSegment !== segment) setSegment(effectiveSegment);
  }, [effectiveSegment, segment, setSegment]);

  // Apply a one-shot pending segment on focus (e.g. Home "View all" → always
  // Workouts). Re-asserts intent even when react-native-screens froze this hub
  // on its last-rendered (Exercises) frame while it was backgrounded. Returns
  // null on an ordinary re-focus, so a manual toggle to Exercises still sticks.
  useFocusEffect(
    useCallback(() => {
      const pending = consumePendingSegment();
      if (pending) setSegment(pending);
    }, [consumePendingSegment, setSegment]),
  );

  // Together's own two buttons (canvas row 1): My code, then settings.
  const actions =
    effectiveSegment === "Together" ? (
      <>
        <HeaderIconButton
          icon={QrCode}
          label="My code"
          onPress={() =>
            router.push({
              pathname: "/(app)/together/partners",
              params: { code: "1" },
            } as never)
          }
        />
        <HeaderIconButton
          icon={Settings}
          label="Together settings"
          onPress={() => router.push("/(app)/together/settings" as never)}
        />
      </>
    ) : null;

  return (
    <ScreenShell
      template="tab"
      title="Train"
      actions={actions}
      testID="train-hub"
      headerTestID="train-header"
    >
      <View paddingHorizontal={16} paddingVertical={12}>
        <Segmented
          // Gyms is shown to EVERYONE, entitled or not — AC-7.2b makes the
          // segment an advertising surface, and its own body renders the pitch.
          // Hiding it from the unentitled would remove the only place the
          // feature is discoverable before a workout is opened.
          options={
            showTraining
              ? ["Training", "Workouts", "Exercises", "Together", "Gyms"]
              : ["Workouts", "Exercises", "Together", "Gyms"]
          }
          value={effectiveSegment}
          onChange={(next) => {
            // Narrow rather than cast — if the option set ever drifts, an
            // unrecognised value is ignored instead of silently coercing.
            if (
              next === "Training" ||
              next === "Workouts" ||
              next === "Exercises" ||
              next === "Together" ||
              next === "Gyms"
            ) {
              setSegment(next);
            }
          }}
          testID="train-segment"
        />
      </View>
      <View flex={1}>
        {effectiveSegment === "Training" ? (
          <TrainOverviewContainer />
        ) : effectiveSegment === "Workouts" ? (
          <WorkoutsListContainer />
        ) : effectiveSegment === "Together" ? (
          <TogetherHubContainer />
        ) : effectiveSegment === "Gyms" ? (
          <GymsSegmentContainer />
        ) : (
          <ExerciseListContainer />
        )}
      </View>
    </ScreenShell>
  );
}
