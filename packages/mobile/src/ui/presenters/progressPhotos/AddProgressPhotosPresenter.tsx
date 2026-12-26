import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "@tamagui/core";
import { DatePickerField } from "@/ui/components/DatePickerField";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { IconCamera } from "@/ui/components/icons";
import type { ProgressPhotoPose } from "@/domain/models/progressPhotos";
import { usePalette } from "@/ui/theme/ColourMode";
import { KeyValueRow } from "../you/youKit";
import {
  PhotoImage,
  POSE_NAME_KEYS,
  PoseChip,
  type PhotoPoseLabel,
} from "./PhotoTile";
import { useT } from "@/ui/hooks/useT";
import { buttonHeight } from "@/shared/utils/fitWord";

/**
 * <AddProgressPhotosPresenter> — canvas Y3b Add photos (PER-137): Front,
 * Side and Back slots ("Tap to take"; a taken slot shows the photo and
 * "FRONT ✓" and retakes on tap), the date and that day's weight, the
 * privacy line, and a bottom button that only saves once all three are
 * taken ("Add 2 more to save" → "Save photos"). Pure.
 */

export type AddPhotoSlot = {
  pose: ProgressPhotoPose;
  label: PhotoPoseLabel;
  photo: { uri: string } | null;
  busy: boolean;
};

export type AddProgressPhotosPresenterProps = {
  slots: readonly AddPhotoSlot[];
  /** "Today, 27 Oct" · "1 Jun 2026" */
  dateLabel: string;
  /** The day the photos are saved under, `YYYY-MM-DD`. */
  takenOn: string;
  /** Latest day that can be picked (today): no future dates. */
  maxDate: string;
  /** "82.4 kg", or "—" with no weight near today. */
  weightLabel: string;
  canSave: boolean;
  /** "Save photos" · "Add 2 more to save" */
  ctaLabel: string;
  isSaving: boolean;
  onBack(): void;
  onTakePose(pose: ProgressPhotoPose): void;
  /** Brad, 15 Dec: older photos are saved under the day they were taken. */
  onChangeDate(takenOn: string): void;
  onSave(): void;
};

function Slot(p: { slot: AddPhotoSlot; onPress(): void }) {
  const t = useT();
  const s = p.slot;
  const { color, line, pick } = usePalette();
  const pose = t(POSE_NAME_KEYS[s.label]);
  const done = s.photo !== null;
  return (
    <Pressable
      onPress={p.onPress}
      disabled={s.busy}
      accessibilityRole="button"
      accessibilityLabel={
        done
          ? t("train:photos.add.taken", { pose })
          : t("train:photos.add.take", { pose })
      }
      testID={`add-photo-slot-${s.pose}`}
      style={{ flex: 1 }}
    >
      <View
        height={250}
        borderRadius={16}
        overflow="hidden"
        alignItems="center"
        justifyContent="center"
        gap={8}
        borderWidth={done ? 0 : 1.5}
        // Phones have always drawn this solid: "dashed" was dropped at build.
        borderStyle="solid"
        borderColor={line(0.18)}
      >
        {done ? (
          <>
            <LinearGradient
              colors={[
                pick("#2A2E3B", color.$surface3),
                pick("#1A1D29", color.$surface2),
              ]}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                right: 0,
                bottom: 0,
              }}
            />
            <PhotoImage
              uri={s.photo!.uri}
              cacheKey={s.photo!.uri}
              testID={`add-photo-image-${s.pose}`}
            />
            <PoseChip label={`${pose} ✓`} />
          </>
        ) : s.busy ? (
          <LoadingSpinner size="sm" testID={`add-photo-busy-${s.pose}`} />
        ) : (
          <>
            <IconCamera size={28} color={color.$primaryText} />
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={13}
              color="$text3"
            >
              {pose}
            </Text>
            <Text fontFamily="$display" fontSize={11} color="$text3">
              {t("train:photos.add.tapToTake")}
            </Text>
          </>
        )}
      </View>
    </Pressable>
  );
}

export function AddProgressPhotosPresenter(p: AddProgressPhotosPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const insets = useSafeAreaInsets();
  const enabled = p.canSave && !p.isSaving;
  return (
    <ScreenShell
      template="pushed"
      title={t("train:photos.addPhotos")}
      onBack={p.onBack}
      backTestID="add-photos-back"
      testID="add-photos-screen"
    >
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 140,
        }}
      >
        <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text2">
          {t("train:photos.add.intro")}
        </Text>
        <View flexDirection="row" gap={8} marginTop={14}>
          {p.slots.map((slot) => (
            <Slot
              key={slot.pose}
              slot={slot}
              onPress={() => p.onTakePose(slot.pose)}
            />
          ))}
        </View>
        <View marginTop={14}>
          <View
            flexDirection="row"
            alignItems="center"
            gap={10}
            paddingVertical={4}
            borderBottomWidth={1}
            borderColor="$border"
            testID="add-photos-date-row"
          >
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="500"
              fontSize={14}
              color="$text"
            >
              {t("train:photos.add.date")}
            </Text>
            <Text
              fontFamily="$mono"
              fontWeight="600"
              fontSize={14}
              color="$text"
              testID="add-photos-date"
            >
              {p.dateLabel}
            </Text>
            <DatePickerField
              variant="icon"
              label={t("train:photos.add.dayTaken")}
              value={p.takenOn}
              maximumDate={p.maxDate}
              allowClear={false}
              onChange={(day) => {
                if (day) p.onChangeDate(day);
              }}
              testID="add-photos-date-picker"
            />
          </View>
          <KeyValueRow
            label={t("train:photos.add.weightThatDay")}
            value={p.weightLabel}
          />
        </View>
        <Text
          marginTop={10}
          fontFamily="$body"
          fontSize={12}
          lineHeight={17}
          color="$text3"
        >
          {t("train:photos.add.private")}
        </Text>
      </ScrollView>
      <View
        position="absolute"
        left={20}
        right={20}
        bottom={Math.max(insets.bottom, 16) + 14}
      >
        <Pressable
          onPress={p.onSave}
          disabled={!enabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: !enabled, busy: p.isSaving }}
          testID="add-photos-save"
        >
          <View
            {...buttonHeight(52)}
            borderRadius={14}
            backgroundColor="$primary"
            outlineWidth={1}
            outlineColor="$primaryEdge"
            outlineOffset={-1}
            opacity={p.canSave ? 1 : 0.45}
            alignItems="center"
            justifyContent="center"
          >
            {p.isSaving ? (
              <LoadingSpinner size="sm" color={color.$primaryInk} />
            ) : (
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={15}
                lineHeight={18}
                color="$primaryInk"
              >
                {p.ctaLabel}
              </Text>
            )}
          </View>
        </Pressable>
      </View>
    </ScreenShell>
  );
}
