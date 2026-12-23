import { Pressable, ScrollView, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Text, View } from "@tamagui/core";
import {
  IconCamera,
  IconChevronD,
  IconTrash,
  IconX,
} from "@/ui/components/icons";
import { DatePickerField } from "@/ui/components/DatePickerField";
import { color } from "@/ui/theme/tokens";
import { IconButton } from "../you/youKit";
import { PhotoImage, POSE_NAME_KEYS, type PhotoPoseLabel } from "./PhotoTile";
import { useT } from "@/ui/hooks/useT";

/**
 * <ProgressPhotoViewerPresenter> — canvas Y3c photo viewer, LANDSCAPE
 * (Brad, 26 Nov: landscape only, for this page; the container turns the
 * screen). The photo fills the screen; one bar across the top, as on the
 * canvas: Close, one dropdown for pose and date ("Front · 25 Oct 2026"),
 * that date's weight, body fat and change vs the latest photos, then Add
 * photos. The dropdown holds the pose switch and every date with photos.
 *
 * Brad, 15 Dec: "Change date" sits above Delete in the dropdown and moves
 * the shown set to another day (no future days).
 *
 * PER-184: the canvas draws no Delete in the bar, so "Delete these photos"
 * (Brad approved) sits at the foot of the dropdown, under the dates. It is
 * the only way to delete a set, so it stays.
 *
 * The one-row bar only fits a landscape screen. When the screen is still
 * portrait (a 1.2.0 binary over the air, iPad multitasking, or a lock that
 * failed) the numbers drop to a second row so Add stays on screen
 * (Inspector Brad, #573). The canvas has no portrait frame. Pure.
 */

export type ViewerDateOption = {
  id: string;
  /** "25 Oct 2026" */
  label: string;
  /** "82.4 kg" or "" */
  weight: string;
  selected: boolean;
};

export type ProgressPhotoViewerPresenterProps = {
  photo: { uri: string; cacheKey: string } | null;
  pose: PhotoPoseLabel;
  dateLabel: string;
  /** The shown set's day (`YYYY-MM-DD`), "" with no set. */
  takenOn: string;
  /** Latest day that can be picked (today). */
  maxDate: string;
  /** Weight · Body fat · vs latest, values already formatted. */
  data: readonly { value: string; label: string }[];
  accessibilityLabel: string;
  open: boolean;
  dates: readonly ViewerDateOption[];
  onClose(): void;
  onToggle(): void;
  onSelectPose(pose: PhotoPoseLabel): void;
  onSelectDate(id: string): void;
  onAdd(): void;
  /** Brad, 15 Dec: move the shown set to the day it was taken. */
  onChangeDate(takenOn: string): void;
  onDelete(): void;
};

const POSES: PhotoPoseLabel[] = ["Front", "Side", "Back"];

/** The ids of the numbers in the bar, which also make their testIDs. */
export const VIEWER_STAT = {
  weight: "Weight",
  bodyFat: "Body fat",
  vsLatest: "vs latest",
} as const;

const STAT_KEYS: Record<
  string,
  | "train:photos.viewer.weight"
  | "train:photos.viewer.bodyFat"
  | "train:photos.viewer.vsLatest"
> = {
  [VIEWER_STAT.weight]: "train:photos.viewer.weight",
  [VIEWER_STAT.bodyFat]: "train:photos.viewer.bodyFat",
  [VIEWER_STAT.vsLatest]: "train:photos.viewer.vsLatest",
};

export function ProgressPhotoViewerPresenter(
  p: ProgressPhotoViewerPresenterProps,
) {
  const t = useT();
  const pose = t(POSE_NAME_KEYS[p.pose]);
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const landscape = width > height;
  // Canvas bar: 18pt top, 28pt sides, clear of the notch in landscape;
  // the portrait fallback keeps the earlier 8pt top and 16pt sides.
  const barTop = insets.top + (landscape ? 18 : 8);
  const barLeft = landscape ? Math.max(insets.left, 28) : 16;
  const barRight = landscape ? Math.max(insets.right, 28) : 16;
  const stats = (
    <View
      flexDirection="row"
      gap={22}
      marginLeft={landscape ? 8 : 4}
      marginTop={landscape ? 0 : 14}
      testID={landscape ? "photo-viewer-stats" : "photo-viewer-stats-row2"}
    >
      {p.data.map((d) => (
        <View key={d.label} testID={`photo-viewer-data-${d.label}`}>
          <Text fontFamily="$mono" fontWeight="600" fontSize={16} color="$text">
            {d.value}
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10}
            letterSpacing={1.4}
            textTransform="uppercase"
            color="$text3"
          >
            {STAT_KEYS[d.label] ? t(STAT_KEYS[d.label]!) : d.label}
          </Text>
        </View>
      ))}
    </View>
  );
  return (
    <View flex={1} backgroundColor="$bg" testID="photo-viewer-screen">
      <View
        flex={1}
        accessible
        accessibilityRole="image"
        accessibilityLabel={p.accessibilityLabel}
      >
        <LinearGradient
          colors={["#2A2E3B", "#141620"]}
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
        />
        {p.photo && (
          <PhotoImage
            uri={p.photo.uri}
            cacheKey={p.photo.cacheKey}
            fit="contain"
            testID="photo-viewer-image"
          />
        )}
      </View>

      <LinearGradient
        colors={["rgba(10,11,18,0.85)", "rgba(10,11,18,0)"]}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          top: 0,
          paddingTop: barTop,
          paddingLeft: barLeft,
          paddingRight: barRight,
          paddingBottom: 24,
        }}
      >
        <View flexDirection="row" alignItems="center" gap={landscape ? 14 : 10}>
          <IconButton
            label={t("train:photos.viewer.close")}
            onPress={p.onClose}
            testID="photo-viewer-close"
          >
            <IconX size={20} color={color.$text} />
          </IconButton>
          <Pressable
            onPress={p.onToggle}
            accessibilityRole="button"
            accessibilityLabel={t("train:photos.viewer.choose", {
              pose,
              date: p.dateLabel,
            })}
            accessibilityState={{ expanded: p.open }}
            testID="photo-viewer-dropdown"
            style={{ flexShrink: 1 }}
          >
            <View
              flexDirection="row"
              alignItems="center"
              gap={8}
              height={44}
              paddingHorizontal={14}
              borderRadius={12}
              backgroundColor="rgba(18,20,29,0.9)"
              borderWidth={1}
              borderColor="$border3"
            >
              <Text
                fontFamily="$display"
                fontWeight="700"
                fontSize={15}
                color="$text"
                numberOfLines={1}
                flexShrink={1}
              >
                {`${pose} · ${p.dateLabel}`}
              </Text>
              <IconChevronD size={16} color={color.$text} />
            </View>
          </Pressable>
          {landscape && stats}
          <View flex={1} />
          <IconButton
            label={t("train:photos.addPhotos")}
            onPress={p.onAdd}
            testID="photo-viewer-add"
          >
            <IconCamera size={20} color={color.$primary} />
          </IconButton>
        </View>
        {!landscape && stats}
      </LinearGradient>

      {p.open && (
        <View
          position="absolute"
          top={barTop + 52}
          left={barLeft + 58}
          width={300}
          maxHeight={360}
          borderRadius={16}
          backgroundColor="$surface"
          borderWidth={1}
          borderColor="rgba(255,255,255,0.12)"
          padding={10}
          gap={6}
          accessibilityLabel={t("train:photos.viewer.chooseList")}
          testID="photo-viewer-listbox"
        >
          <View
            flexDirection="row"
            gap={2}
            padding={3}
            borderRadius={999}
            backgroundColor="$surface"
            borderWidth={1}
            borderColor="rgba(255,255,255,0.08)"
            accessibilityRole="tablist"
            accessibilityLabel={t("train:photos.viewer.pose")}
          >
            {POSES.map((option) => {
              const on = option === p.pose;
              return (
                <Pressable
                  key={option}
                  onPress={() => p.onSelectPose(option)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                  testID={`photo-viewer-pose-${option}`}
                  style={{ flex: 1 }}
                >
                  <View
                    height={32}
                    borderRadius={999}
                    alignItems="center"
                    justifyContent="center"
                    backgroundColor={on ? "$surface4" : "transparent"}
                  >
                    <Text
                      fontFamily="$display"
                      fontWeight="600"
                      fontSize={13}
                      color={on ? "$text" : "$text3"}
                    >
                      {t(POSE_NAME_KEYS[option])}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <ScrollView>
            {p.dates.map((d) => (
              <Pressable
                key={d.id}
                onPress={() => p.onSelectDate(d.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: d.selected }}
                testID={`photo-viewer-date-${d.id}`}
              >
                <View
                  flexDirection="row"
                  alignItems="center"
                  gap={10}
                  minHeight={44}
                  paddingHorizontal={12}
                  borderRadius={10}
                  backgroundColor={
                    d.selected ? "rgba(34,211,238,0.12)" : "transparent"
                  }
                >
                  <Text
                    flex={1}
                    fontFamily="$display"
                    fontWeight="600"
                    fontSize={14}
                    color="$text"
                  >
                    {d.label}
                  </Text>
                  <Text fontFamily="$mono" fontSize={12} color="$text3">
                    {d.weight}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
          <View
            flexDirection="row"
            alignItems="center"
            gap={10}
            minHeight={44}
            paddingLeft={12}
            borderTopWidth={1}
            borderColor="rgba(255,255,255,0.08)"
            testID="photo-viewer-change-date"
          >
            <Text
              flex={1}
              fontFamily="$display"
              fontWeight="600"
              fontSize={14}
              color="$text"
            >
              {t("train:photos.viewer.changeDate")}
            </Text>
            <DatePickerField
              variant="icon"
              label={t("train:photos.viewer.dayTaken")}
              value={p.takenOn}
              maximumDate={p.maxDate}
              allowClear={false}
              onChange={(day) => {
                if (day) p.onChangeDate(day);
              }}
              testID="photo-viewer-date-picker"
            />
          </View>
          <Pressable
            onPress={p.onDelete}
            accessibilityRole="button"
            accessibilityLabel={t("train:photos.viewer.delete")}
            testID="photo-viewer-delete"
          >
            <View
              flexDirection="row"
              alignItems="center"
              gap={10}
              minHeight={44}
              paddingHorizontal={12}
              borderTopWidth={1}
              borderColor="rgba(255,255,255,0.08)"
            >
              <IconTrash size={16} color={color.$error} />
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                color="$error"
              >
                {t("train:photos.viewer.delete")}
              </Text>
            </View>
          </Pressable>
        </View>
      )}
    </View>
  );
}
