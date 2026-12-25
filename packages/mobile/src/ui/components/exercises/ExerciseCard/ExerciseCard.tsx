import { currentLanguage } from "@persistence/i18n";
import { Text, View } from "@tamagui/core";
import { Image } from "expo-image";
import { memo } from "react";
import { Pressable } from "react-native";

import { exerciseMedia } from "@/domain/services/exerciseMedia.service";
import type { Exercise, ExerciseDifficulty } from "@/domain/models/exercise";
import { RowChevron, useFlatHairline } from "@/ui/components/composite/Flat";
import { IconPlay } from "@/ui/components/icons";
import { themed, usePalette } from "@/ui/theme/ColourMode";
import { referenceName } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";

/**
 * <ExerciseCard> — a row of Train › Library › Exercises (PER-247, canvas T5):
 * the name (MINE beside your own), "Quads, glutes · Barbell, rack", then the
 * difficulty. A flat row between hairlines; it was a card.
 *
 * An exercise with a demonstration image (photo or GIF) shows it as a 56pt
 * thumbnail on the left; with only a video, a small play tile marks that a
 * demo exists. Muscle and equipment text reads the adapter-resolved `*Labels`
 * (the raw groups are DB UUIDs).
 *
 * This is the LIBRARY row — distinct from the root `@/ui/components/
 * ExerciseCard` still used by the active-session surfaces.
 */

const useDifficulty = themed(
  ({
    color,
    wash,
    pick,
  }): Record<ExerciseDifficulty, { ink: string; fill: string }> => ({
    beginner: { ink: color.$successText, fill: wash("success", 0.12) },
    intermediate: { ink: color.$primaryText, fill: wash("primary", 0.1) },
    advanced: {
      ink: color.$emberText,
      fill: pick(wash("ember", 0.12), color.$emberDim),
    },
    expert: { ink: color.$errorText, fill: wash("error", 0.1) },
  }),
);

/** "Quads, glutes": lower case after the first, but "EZ bar" keeps its EZ. */
function listed(labels: readonly string[]): string {
  // German nouns keep their capital.
  if (currentLanguage() !== "en") return labels.join(", ");
  return labels
    .map((label, i) =>
      i === 0
        ? label
        : label
            .split(" ")
            .map((w) => (/^.+[A-Z]/.test(w) ? w : w.toLowerCase()))
            .join(" "),
    )
    .join(", ");
}

/** Both of two muscles; the first and "+2" of three (canvas "Quads +2"). */
export function muscleLine(labels: readonly string[]): string {
  return labels.length > 2
    ? `${labels[0]} +${labels.length - 1}`
    : listed(labels);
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
  /** The athlete made it. `isCustom` is also true for a coach's exercise. */
  mine?: boolean;
  /** The list's first row draws no hairline above it. */
  first?: boolean;
  testID?: string;
};

function ExerciseCardBase({
  exercise,
  onPress,
  onLongPress,
  mine = false,
  first = false,
  testID,
}: ExerciseCardProps) {
  const { color, edge } = usePalette();
  const hairline = useFlatHairline();
  const t = useT();
  // `*Labels` are parallel-indexed with the UUID arrays; the adapter emits
  // "" for ids it couldn't resolve (partial reference-cache hydration).
  const known = (labels?: readonly string[]) =>
    (labels ?? []).filter((l) => l.length > 0);
  const muscles = muscleLine(
    known(exercise.primaryMuscleGroupLabels).map((l) =>
      referenceName("muscleGroup", l),
    ),
  );
  const equipment = listed(
    known(exercise.equipmentLabels)
      .slice(0, 2)
      .map((l) => referenceName("equipment", l)),
  );
  // English shows the stored value, as before.
  const difficulty =
    currentLanguage() === "en"
      ? exercise.difficulty
      : t(`reference:difficulty.${exercise.difficulty}`);
  const media = exerciseMedia(exercise);
  const tone = useDifficulty()[exercise.difficulty];

  return (
    <Pressable
      onPress={() => onPress(exercise.id)}
      onLongPress={onLongPress ? () => onLongPress(exercise.id) : undefined}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={[
        t("train:exercise.card.open", { name: exercise.name }),
        mine ? t("train:exercise.row.yours") : "",
        difficulty,
        muscles,
        equipment,
      ]
        .filter(Boolean)
        .join(", ")}
      style={cardPressStyle}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={12}
        minHeight={52}
        borderTopWidth={first ? 0 : 1}
        style={{ borderTopColor: hairline }}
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
        <View flex={1} minWidth={0}>
          <View flexDirection="row" alignItems="center" gap={6}>
            <Text
              flexShrink={1}
              fontFamily="$display"
              fontWeight="600"
              fontSize={14}
              lineHeight={18}
              color="$text"
              testID={testID ? `${testID}-name` : undefined}
            >
              {exercise.name}
            </Text>
            {mine ? (
              <View
                borderWidth={1}
                borderRadius={5}
                paddingHorizontal={5}
                paddingVertical={2}
                style={{ borderColor: edge("primary", 0.4) }}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={9.5}
                  lineHeight={11}
                  letterSpacing={0.6}
                  color="$primaryText"
                >
                  {t("train:exercise.row.mine")}
                </Text>
              </View>
            ) : null}
          </View>
          {muscles || equipment ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={17}
              color="$text3"
              testID={testID ? `${testID}-detail` : undefined}
            >
              {muscles ? <Text color="$text2">{muscles}</Text> : null}
              {muscles && equipment ? " · " : null}
              {equipment || null}
            </Text>
          ) : null}
        </View>
        <View
          borderRadius={5}
          paddingHorizontal={6}
          paddingVertical={3}
          flexShrink={0}
          style={{ backgroundColor: tone.fill }}
        >
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10}
            lineHeight={12}
            letterSpacing={0.6}
            textTransform="uppercase"
            style={{ color: tone.ink }}
          >
            {difficulty}
          </Text>
        </View>
        <RowChevron />
      </View>
    </Pressable>
  );
}

export const ExerciseCard = memo(ExerciseCardBase);
