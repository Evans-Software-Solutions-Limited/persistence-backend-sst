import { Text, View } from "@tamagui/core";
import { Image } from "expo-image";
import { memo } from "react";
import { Pressable } from "react-native";

import { exerciseMedia } from "@/domain/services/exerciseMedia.service";
import { IconPlay } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import type { Exercise, ExerciseDifficulty } from "@/domain/models/exercise";
import { Pill } from "@/ui/components/foundation/Pill";
import type { PillTone } from "@/ui/components/foundation/tones";

/**
 * <ExerciseCard> — Train > Exercises library card.
 * Source: ~/Downloads/handoff/design-source/prototype-hubs.jsx:128–143
 * (`TrainExercisesContent`) + screens/library.jsx:145–165.
 *
 * `$surface2` card with a fixed 3pt `$primary` left-border (the prototype's
 * border is always primary — NOT muscle-derived, which also sidesteps the
 * UUID-vs-enum issue). Header = name + difficulty pill; body = description;
 * footer = primary-muscle pill + neutral equipment pills. An exercise with a
 * demonstration image (photo or GIF) shows it as a 56pt thumbnail on the
 * left; with only a video, a small play tile marks that a demo exists.
 * Muscle/equipment
 * text reads the adapter-resolved `*Labels` (the raw groups are DB UUIDs).
 *
 * This is the LIBRARY card — distinct from the root `@/ui/components/
 * ExerciseCard` still used by the active-session surfaces.
 */

const DIFFICULTY_TONE: Record<ExerciseDifficulty, PillTone> = {
  beginner: "success",
  intermediate: "gold",
  advanced: "error",
  expert: "error",
};

/** Capitalise the enum for the pill label (e.g. "beginner" -> "Beginner");
 * the <Pill> renders it uppercase visually. */
function difficultyLabel(difficulty: ExerciseDifficulty): string {
  return difficulty.charAt(0).toUpperCase() + difficulty.slice(1);
}

/** Pressable feedback — dim to 0.9 while pressed. Extracted so both press
 * branches are unit-testable. */
export const cardPressStyle = ({ pressed }: { pressed: boolean }) => ({
  opacity: pressed ? 0.9 : 1,
});

export type ExerciseCardProps = {
  exercise: Exercise;
  onPress: (id: string) => void;
  /** Owner-only long-press → destructive-delete confirm (AC 7.17). */
  onLongPress?: (id: string) => void;
  testID?: string;
};

function ExerciseCardBase({
  exercise,
  onPress,
  onLongPress,
  testID,
}: ExerciseCardProps) {
  // `*Labels` are parallel-indexed with the UUID arrays; the adapter emits
  // "" for ids it couldn't resolve (partial reference-cache hydration). Drop
  // those empties — otherwise we'd render ghost pills (and collide on key=""),
  // and a leading unresolved muscle would hide an otherwise-renderable [1].
  const muscle = (exercise.primaryMuscleGroupLabels ?? []).find(
    (l) => l.length > 0,
  );
  const equipment = (exercise.equipmentLabels ?? [])
    .filter((e) => e.length > 0)
    .slice(0, 2);
  const hasTags = Boolean(muscle) || equipment.length > 0;
  const media = exerciseMedia(exercise);

  return (
    <Pressable
      onPress={() => onPress(exercise.id)}
      onLongPress={onLongPress ? () => onLongPress(exercise.id) : undefined}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`Open ${exercise.name}`}
      style={cardPressStyle}
    >
      <View
        backgroundColor="$surface2"
        borderWidth={1}
        borderColor="$border"
        borderLeftWidth={3}
        borderLeftColor="$primary"
        borderRadius={14}
        padding={14}
        flexDirection="row"
        gap={12}
      >
        {media.imageUrl ? (
          <Image
            source={{ uri: media.imageUrl }}
            style={{ width: 56, height: 56, borderRadius: 10 }}
            contentFit="cover"
            transition={150}
            cachePolicy="memory-disk"
            // A GIF would animate every row of a 2000-row list.
            autoplay={false}
            accessible={false}
            testID={testID ? `${testID}-thumbnail` : undefined}
          />
        ) : media.videoUrl ? (
          <View
            width={56}
            height={56}
            borderRadius={10}
            backgroundColor="$surface3"
            alignItems="center"
            justifyContent="center"
            testID={testID ? `${testID}-video` : undefined}
          >
            <IconPlay size={18} color={color.$text2} />
          </View>
        ) : null}
        <View flex={1}>
          <View
            flexDirection="row"
            justifyContent="space-between"
            alignItems="flex-start"
            gap={8}
          >
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="700"
              fontSize={15}
              color="$text"
              numberOfLines={1}
              testID={testID ? `${testID}-name` : undefined}
            >
              {exercise.name}
            </Text>
            <Pill tone={DIFFICULTY_TONE[exercise.difficulty]} size="xs">
              {difficultyLabel(exercise.difficulty)}
            </Pill>
          </View>

          {exercise.description ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
              numberOfLines={2}
              marginTop={6}
            >
              {exercise.description}
            </Text>
          ) : null}

          {hasTags ? (
            <View flexDirection="row" gap={6} marginTop={8} flexWrap="wrap">
              {/* Muscle + equipment tags stay neutral/subtle — the difficulty
                pill is the card's single colour accent (mirrors the subtle
                single-accent treatment on the Workouts rows). */}
              {muscle ? (
                <Pill tone="neutral" size="xs">
                  {muscle}
                </Pill>
              ) : null}
              {equipment.map((e, i) => (
                <Pill key={`${i}-${e}`} tone="neutral" size="xs">
                  {e}
                </Pill>
              ))}
            </View>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

export const ExerciseCard = memo(ExerciseCardBase);
