import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { Image } from "expo-image";

import type { Exercise, ExerciseDifficulty } from "@/domain/models/exercise";
import { Btn, Pill } from "@/ui/components/foundation";
import type { PillTone } from "@/ui/components/foundation";
import {
  IconAlert,
  IconChevronR,
  IconDumbbell,
  IconEdit,
  IconPlay,
} from "@/ui/components/icons";
import {
  exerciseMedia,
  type ExerciseMedia,
} from "@/domain/services/exerciseMedia.service";
import { usePalette } from "@/ui/theme/ColourMode";
import type { ApiError } from "@/shared/errors";
import { referenceName } from "@/shared/utils";
import { Skeleton } from "@/ui/components/Skeleton";
import { ExerciseRecordsCarousel } from "./ExerciseRecordsCarousel";
import type { ExerciseRecordCard } from "./exerciseRecordCards";
import { useT } from "@/ui/hooks/useT";

/**
 * <ExerciseDetailPresenter> — full-screen exercise detail.
 *
 * Spec: specs/04-workout-management/requirements.md STORY-007 (AC 7.1–7.3)
 *       design.md § <ExerciseDetailPresenter>
 *
 * Top to bottom (PER-247, Brad): the name as the page title with the level,
 * a 16:9 demonstration that is always the same size, the records, a way to
 * the full history, then description, instructions, muscles and equipment.
 * Plain sections, each only when it has content.
 *
 * Header: Back and, for the owner, Edit (AC 7.3). Muscle and equipment text
 * reads the adapter-resolved `*Labels` (the raw arrays are DB UUIDs).
 */

/** Difficulty → pill tone, identical to <ExerciseCard> so the level reads the
 * same colour across the list and the detail. */
const DIFFICULTY_TONE: Record<ExerciseDifficulty, PillTone> = {
  beginner: "success",
  intermediate: "gold",
  advanced: "error",
  expert: "error",
};

/** Drop the adapter's empty-string placeholders for ids it couldn't resolve
 * (partial reference-cache hydration) so we never render a blank name. */
function resolvedLabels(labels: string[] | undefined): string[] {
  return (labels ?? []).filter((l) => l.length > 0);
}

export type ExerciseDetailProps = {
  exercise: Exercise | null;
  isLoading: boolean;
  error: ApiError | null;
  /** Owner of the exercise — gates the Edit affordance (AC 7.3). */
  isOwner: boolean;
  onClose: () => void;
  onEdit: () => void;
  onOpenVideo: () => void;
  onRetry: () => void;
  /** The records and the estimate, in the order they roll. */
  records: readonly ExerciseRecordCard[];
  /** Why there are no `records`: still asking, couldn't ask, or none yet. */
  recordsStatus: "loading" | "error" | "ready";
  /** The page is the one on screen (the records only roll then). */
  isFocused: boolean;
  onViewHistory: () => void;
};

export function ExerciseDetailPresenter({
  exercise,
  isLoading,
  error,
  isOwner,
  onClose,
  onEdit,
  onOpenVideo,
  onRetry,
  records,
  recordsStatus,
  isFocused,
  onViewHistory,
}: ExerciseDetailProps) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      bottomInset
      onBack={onClose}
      action={
        isOwner && exercise ? (
          <HeaderIconButton
            icon={IconEdit}
            onPress={onEdit}
            label={t("train:exercise.detail.edit")}
            testID="exercise-detail-edit"
          />
        ) : null
      }
      testID="exercise-detail-screen"
    >
      {isLoading && !exercise ? (
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          gap={10}
          testID="exercise-detail-loading"
        >
          <IconDumbbell size={24} color={color.$text3} />
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {t("train:exercise.detail.loading")}
          </Text>
        </View>
      ) : error && !exercise ? (
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          paddingHorizontal={32}
          gap={10}
          testID="exercise-detail-error"
        >
          <IconAlert size={24} color={color.$emberText} />
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={16}
            color="$text"
          >
            {t("train:exercise.detail.loadError")}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            textAlign="center"
          >
            {error.message}
          </Text>
          <Btn
            variant="outline"
            tone="primary"
            size="sm"
            onPress={onRetry}
            testID="exercise-detail-retry"
          >
            {t("tryAgain")}
          </Btn>
        </View>
      ) : exercise ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 18 }}
          showsVerticalScrollIndicator={false}
          testID="exercise-detail-scroll"
        >
          <View
            flexDirection="row"
            flexWrap="wrap"
            alignItems="center"
            gap={10}
          >
            <Text
              flexGrow={1}
              flexShrink={1}
              flexBasis={200}
              fontFamily="$display"
              fontWeight="800"
              fontSize={24}
              lineHeight={30}
              letterSpacing={-0.6}
              color="$text"
              accessibilityRole="header"
              testID="exercise-detail-name"
            >
              {exercise.name}
            </Text>
            <Pill tone={DIFFICULTY_TONE[exercise.difficulty]} size="sm">
              {t(`reference:difficulty.${exercise.difficulty}`)}
            </Pill>
          </View>

          <Demonstration
            media={exerciseMedia(exercise)}
            name={exercise.name}
            onOpenVideo={onOpenVideo}
          />

          <View gap={4}>
            {records.length > 0 ? (
              <ExerciseRecordsCarousel cards={records} isFocused={isFocused} />
            ) : recordsStatus === "loading" ? (
              <Skeleton
                width="100%"
                height={86}
                testID="exercise-records-loading"
              />
            ) : (
              <Text
                fontFamily="$body"
                fontSize={13}
                lineHeight={18}
                color="$text3"
                testID="exercise-records-none"
              >
                {recordsStatus === "error"
                  ? t("train:exercise.records.loadError")
                  : t("train:exercise.records.none")}
              </Text>
            )}
            <Pressable
              onPress={onViewHistory}
              accessibilityRole="button"
              testID="exercise-detail-history"
              style={({ pressed }) => ({
                minHeight: 44,
                flexDirection: "row",
                alignItems: "center",
                alignSelf: "flex-start",
                gap: 4,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={14}
                color="$primaryText"
              >
                {t("train:exercise.history.viewAll")}
              </Text>
              <IconChevronR size={16} color={color.$primaryText} />
            </Pressable>
          </View>

          {exercise.description ? (
            <Section label={t("train:exercise.detail.description")}>
              <Text
                fontFamily="$body"
                fontSize={14}
                lineHeight={21}
                color="$text2"
              >
                {exercise.description}
              </Text>
            </Section>
          ) : null}

          {exercise.instructions ? (
            <Section label={t("train:exercise.detail.instructions")}>
              <Text
                fontFamily="$body"
                fontSize={14}
                lineHeight={21}
                color="$text2"
              >
                {exercise.instructions}
              </Text>
            </Section>
          ) : null}

          <Names
            label={t("train:exercise.detail.primary")}
            labels={resolvedLabels(exercise.primaryMuscleGroupLabels).map((l) =>
              referenceName("muscleGroup", l),
            )}
            testID="exercise-detail-primary"
          />
          <Names
            label={t("train:exercise.detail.secondary")}
            labels={resolvedLabels(exercise.secondaryMuscleGroupLabels).map(
              (l) => referenceName("muscleGroup", l),
            )}
            testID="exercise-detail-secondary"
          />
          <Names
            label={t("train:exercise.detail.equipment")}
            labels={resolvedLabels(exercise.equipmentLabels).map((l) =>
              referenceName("equipment", l),
            )}
            testID="exercise-detail-equipment"
          />
        </ScrollView>
      ) : (
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          paddingHorizontal={32}
          gap={8}
          testID="exercise-detail-empty"
        >
          <IconDumbbell size={26} color={color.$text3} />
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={16}
            color="$text"
          >
            {t("train:exercise.detail.notFound")}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            textAlign="center"
          >
            {t("train:exercise.detail.notFoundBody")}
          </Text>
        </View>
      )}
    </ScreenShell>
  );
}

/**
 * The exercise demonstration. A photo or GIF shows inline (GIFs animate in
 * expo-image); with a video as well, the image carries a play badge and
 * opens the video. A video alone gets a play panel, and no media a quiet
 * placeholder. Always full width at 16:9, so the page never changes shape.
 */
function Demonstration({
  media,
  name,
  onOpenVideo,
}: {
  media: ExerciseMedia;
  name: string;
  onOpenVideo: () => void;
}) {
  const { color } = usePalette();
  const t = useT();
  const { imageUrl, videoUrl } = media;
  if (!imageUrl && !videoUrl) {
    return (
      <View
        width="100%"
        aspectRatio={16 / 9}
        alignItems="center"
        justifyContent="center"
        gap={10}
        paddingHorizontal={24}
        borderRadius={14}
        backgroundColor="$surface2"
        testID="exercise-detail-media-empty"
      >
        <IconDumbbell size={24} color={color.$text3} />
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          textAlign="center"
        >
          {t("train:exercise.detail.noDemo")}
        </Text>
      </View>
    );
  }
  const image = imageUrl ? (
    <Image
      source={{ uri: imageUrl }}
      style={{ width: "100%", aspectRatio: 16 / 9, borderRadius: 14 }}
      contentFit="cover"
      transition={200}
      cachePolicy="memory-disk"
      accessibilityLabel={t("train:exercise.detail.demo", { name })}
      testID="exercise-detail-photo"
    />
  ) : null;
  if (!videoUrl) return image;
  return (
    <Pressable
      onPress={onOpenVideo}
      accessibilityRole="button"
      accessibilityLabel={t("train:exercise.detail.watchNamed", { name })}
      testID="exercise-detail-video"
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <View
        width="100%"
        aspectRatio={16 / 9}
        borderRadius={14}
        overflow="hidden"
        backgroundColor="$surface2"
        borderWidth={imageUrl ? 0 : 1}
        borderColor="$border"
        alignItems="center"
        justifyContent="center"
      >
        {image ? (
          <View position="absolute" top={0} left={0} right={0} bottom={0}>
            {image}
          </View>
        ) : null}
        <View
          width={52}
          height={52}
          borderRadius={9999}
          backgroundColor="$primary"
          style={{
            outlineWidth: 1,
            outlineColor: color.$primaryEdge,
            outlineOffset: -1,
          }}
          alignItems="center"
          justifyContent="center"
        >
          <IconPlay
            size={22}
            color={color.$primaryInk}
            fill={color.$primaryInk}
          />
        </View>
        {imageUrl ? null : (
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={13}
            color="$text2"
            marginTop={10}
          >
            {t("train:exercise.detail.watch")}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** Eyebrow-labelled content block, matching the form's `FieldLabel` eyebrow. */
function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View gap={8}>
      <SectionLabel>{label}</SectionLabel>
      {children}
    </View>
  );
}

function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <Text
      fontFamily="$display"
      fontSize={10.5}
      fontWeight="600"
      letterSpacing={1.7}
      textTransform="uppercase"
      color="$text3"
      accessibilityRole="header"
    >
      {children}
    </Text>
  );
}

/** A labelled line of names; nothing when none resolved. */
function Names({
  label,
  labels,
  testID,
}: {
  label: string;
  labels: string[];
  testID: string;
}) {
  if (labels.length === 0) return null;
  return (
    <View gap={8} testID={testID}>
      <SectionLabel>{label}</SectionLabel>
      <Text fontFamily="$body" fontSize={14} lineHeight={21} color="$text2">
        {labels.join(", ")}
      </Text>
    </View>
  );
}
