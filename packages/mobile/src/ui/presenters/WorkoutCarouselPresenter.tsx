import { ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { WorkoutCarouselCard } from "@/ui/components/composite/WorkoutCarouselCard";
import { useT } from "@/ui/hooks/useT";

/**
 * <WorkoutCarouselPresenter> — Home's "Workouts" carousel (home.jsx:181
 * `WorkoutCarousel`). Horizontal scroll of the signed-off
 * <WorkoutCarouselCard> (260pt tiles, first promoted). Pure; the container
 * maps `useWorkouts().mine` → items and wires navigation.
 */

export type WorkoutCarouselItem = {
  id: string;
  title: string;
  mins: number;
  sub: string;
  chips: string[];
  coachAssigned?: boolean;
};

export type WorkoutCarouselProps = {
  workouts: WorkoutCarouselItem[];
  isLoading?: boolean;
  onOpenWorkout: (id: string) => void;
  testID?: string;
};

export function WorkoutCarouselPresenter({
  workouts,
  isLoading = false,
  onOpenWorkout,
  testID = "workout-carousel",
}: WorkoutCarouselProps) {
  const t = useT();
  // Cold-start with no cache → a single skeleton tile (the card owns its
  // skeleton variant per 04 STORY-004 AC 4.6).
  if (isLoading && workouts.length === 0) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: 12, paddingRight: 4 }}
        testID={`${testID}-loading`}
      >
        <WorkoutCarouselCard
          title=""
          mins={0}
          sub=""
          chips={[]}
          loading
          testID={`${testID}-skeleton`}
        />
      </ScrollView>
    );
  }

  if (workouts.length === 0) {
    return (
      <View testID={`${testID}-empty`} paddingVertical={18} alignItems="center">
        <Text fontFamily="$body" fontSize={13} color="$text3">
          {t("train:workout.carousel.empty")}
        </Text>
      </View>
    );
  }

  // Cached rows exist and a refresh is in flight. The rows stay fully rendered
  // and interactive — replacing them with a skeleton would hide usable offline
  // data, which is the whole point of the local cache — so the only signal is a
  // subtle dimming of the strip.
  const isRefreshingOverCache = isLoading && workouts.length > 0;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 12, paddingRight: 4 }}
      style={isRefreshingOverCache ? { opacity: 0.72 } : undefined}
      // testID stays stable whether or not a refresh is in flight — callers and
      // tests address the carousel by this id, and making it stateful would mean
      // "find the carousel" silently depending on network timing.
      testID={testID}
      accessibilityState={{ busy: isRefreshingOverCache }}
    >
      {workouts.map((w, i) => (
        <WorkoutCarouselCard
          key={w.id}
          title={w.title}
          mins={w.mins}
          sub={w.sub}
          chips={w.chips}
          coachAssigned={w.coachAssigned}
          primary={i === 0}
          onPress={() => onOpenWorkout(w.id)}
          testID={`${testID}-card-${i}`}
        />
      ))}
    </ScrollView>
  );
}
