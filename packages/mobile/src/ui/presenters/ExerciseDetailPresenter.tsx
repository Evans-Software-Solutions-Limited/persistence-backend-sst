import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { Image } from "expo-image";

import type { Exercise, ExerciseDifficulty } from "@/domain/models/exercise";
import type {
  ExercisePerformanceSummary,
  PerformanceEstimate,
} from "@/domain/models/exercisePerformance";
import { Btn, Card, Pill } from "@/ui/components/foundation";
import type { PillTone } from "@/ui/components/foundation";
import {
  IconAlert,
  IconDumbbell,
  IconEdit,
  IconPlay,
} from "@/ui/components/icons";
import {
  exerciseMedia,
  type ExerciseMedia,
} from "@/domain/services/exerciseMedia.service";
import { color } from "@/ui/theme/tokens";
import type { ApiError } from "@/shared/errors";
import type { PersonalRecord } from "@/domain/models/record";
import { PRHistoryPresenter } from "@/ui/presenters/PRHistoryPresenter";
import {
  fixedNumber,
  referenceName,
  weightInUnit,
  type WeightUnit,
} from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";

/**
 * <ExerciseDetailPresenter> — full-screen exercise detail.
 *
 * Spec: specs/04-workout-management/requirements.md STORY-007 (AC 7.1–7.3)
 *       design.md § <ExerciseDetailPresenter>
 *
 * Design-port to the foundation system (HeaderBar + Pill + Lucide), NOT a 1:1
 * port of the legacy `exercise-details` screen. Personal records come from the
 * progress history query; recent-set and accessibility sections remain out of
 * scope because the detail endpoint carries neither.
 *
 * Header: Back (leading) + an Edit button shown only to the owner (AC 7.3).
 * Body: the demonstration (photo or GIF inline; a video opens externally, as
 * the app has no in-app player; a quiet "No demonstration yet" when the
 * exercise has no media), name + level pill, then description / primary muscles /
 * secondary muscles / equipment / instructions sections — each rendered only
 * when it has content. Muscle/equipment text reads the adapter-resolved
 * `*Labels` (the raw arrays are DB UUIDs), matching <ExerciseCard>.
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
 * (partial reference-cache hydration) so we never render ghost pills. */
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
  performanceSummary?: ExercisePerformanceSummary | null;
  weightUnit?: WeightUnit;
  personalRecords?: PersonalRecord[];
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
  performanceSummary = null,
  weightUnit = "kg",
  personalRecords = [],
}: ExerciseDetailProps) {
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={t("train:exercise.detail.title")}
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
          <IconAlert size={24} color={color.$ember} />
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
          <Demonstration
            media={exerciseMedia(exercise)}
            name={exercise.name}
            onOpenVideo={onOpenVideo}
          />

          {performanceSummary?.estimatedOneRepMax ? (
            <EstimatedOneRepMaxBanner
              value={performanceSummary.estimatedOneRepMax}
              weightUnit={weightUnit}
            />
          ) : null}

          {personalRecords.length > 0 ? (
            <Section label={t("train:exercise.detail.records")}>
              <PRHistoryPresenter
                prs={personalRecords}
                weightUnit={weightUnit}
                testID="exercise-personal-records"
              />
            </Section>
          ) : null}

          {/* Name + level */}
          <View flexDirection="row" alignItems="center" gap={10}>
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="800"
              fontSize={24}
              letterSpacing={-0.6}
              color="$text"
            >
              {exercise.name}
            </Text>
            <Pill tone={DIFFICULTY_TONE[exercise.difficulty]} size="sm">
              {t(`reference:difficulty.${exercise.difficulty}`)}
            </Pill>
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

          <MusclePills
            label={t("train:exercise.detail.primary")}
            labels={resolvedLabels(exercise.primaryMuscleGroupLabels).map((l) =>
              referenceName("muscleGroup", l),
            )}
            tone="primary"
            testID="exercise-detail-primary"
          />
          <MusclePills
            label={t("train:exercise.detail.secondary")}
            labels={resolvedLabels(exercise.secondaryMuscleGroupLabels).map(
              (l) => referenceName("muscleGroup", l),
            )}
            tone="neutral"
            testID="exercise-detail-secondary"
          />
          <MusclePills
            label={t("train:exercise.detail.equipment")}
            labels={resolvedLabels(exercise.equipmentLabels).map((l) =>
              referenceName("equipment", l),
            )}
            tone="gold"
            testID="exercise-detail-equipment"
          />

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

function EstimatedOneRepMaxBanner({
  value,
  weightUnit,
}: {
  value: PerformanceEstimate;
  weightUnit: WeightUnit;
}) {
  const t = useT();
  const estimate = weightInUnit(value.estimateKg, weightUnit);
  const sourceWeight = weightInUnit(value.source.weightKg, weightUnit);
  return (
    <Card
      pad={14}
      radius={14}
      accent="primary"
      testID="exercise-estimated-1rm"
      accessibilityLabel={t("train:exercise.detail.estimateLabel", {
        count: value.source.reps,
        estimate: fixedNumber(estimate, 1),
        weight: fixedNumber(sourceWeight, 1),
        unit: weightUnit,
      })}
    >
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        gap={12}
      >
        <View>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="700"
            letterSpacing={1.5}
            color="$primary"
          >
            {t("train:exercise.detail.estimate")}
          </Text>
          <Text fontFamily="$body" fontSize={12} color="$text3" marginTop={3}>
            {t("train:exercise.detail.estimateFrom", {
              weight: fixedNumber(sourceWeight, 1),
              unit: weightUnit,
              reps: value.source.reps,
            })}
          </Text>
        </View>
        <View flexDirection="row" alignItems="baseline" gap={4}>
          <Text fontFamily="$mono" fontSize={24} fontWeight="700" color="$text">
            {fixedNumber(estimate, 1)}
          </Text>
          <Text fontFamily="$mono" fontSize={12} color="$text3">
            {weightUnit}
          </Text>
        </View>
      </View>
    </Card>
  );
}

/**
 * The exercise demonstration. A photo or GIF shows inline (GIFs animate in
 * expo-image); with a video as well, the image carries a play badge and
 * opens the video. A video alone gets a 16:9 play panel. No media: one quiet
 * line, so the screen doesn't look broken and the instructions stay first.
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
  const t = useT();
  const { imageUrl, videoUrl } = media;
  if (!imageUrl && !videoUrl) {
    return (
      <View
        flexDirection="row"
        alignItems="center"
        gap={10}
        paddingVertical={10}
        paddingHorizontal={12}
        borderRadius={12}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface2"
        testID="exercise-detail-media-empty"
      >
        <IconDumbbell size={16} color={color.$text3} />
        <Text fontFamily="$body" fontSize={13} color="$text3" flex={1}>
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
    >
      {children}
    </Text>
  );
}

/** A labelled row of pills; renders nothing when there are no resolved labels
 * (keeps the empty-section-hidden rule out of the parent's JSX). */
function MusclePills({
  label,
  labels,
  tone,
  testID,
}: {
  label: string;
  labels: string[];
  tone: PillTone;
  testID?: string;
}) {
  if (labels.length === 0) return null;
  return (
    <View gap={8} testID={testID}>
      <SectionLabel>{label}</SectionLabel>
      <View flexDirection="row" flexWrap="wrap" gap={6}>
        {labels.map((l, i) => (
          <Pill key={`${i}-${l}`} tone={tone} size="sm">
            {l}
          </Pill>
        ))}
      </View>
    </View>
  );
}
