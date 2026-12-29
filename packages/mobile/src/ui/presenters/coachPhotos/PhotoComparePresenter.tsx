import { ScreenShell } from "@/ui/components/ScreenShell";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  useWindowDimensions,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { BottomSheet } from "@/ui/components/foundation";
import { IconCheck, IconChevronD, IconX } from "@/ui/components/icons";
import { ModeStatusBar } from "@/ui/theme/AppMode";
import { ColourMode, themed, usePalette } from "@/ui/theme/ColourMode";
import type { CompareMode } from "@/domain/models/coachProgressPhotos";
import { Note } from "@/ui/presenters/coachForms/kit";
import { PanZoomPhoto } from "./PanZoomPhoto";
import {
  CoachPhotoTile,
  CompareStripRow,
  PhotosEyebrow,
  type CoachPhotoView,
  type CompareStripView,
} from "./kit";
import {
  POSE_NAME,
  photosOfflineNote,
  PHOTOS_STATE_COPY,
  type ClientPhotosTabState,
  type PhotosPose,
} from "./ClientPhotosTabPresenter";
import { useT } from "@/ui/hooks/useT";
import { fitWord } from "@/shared/utils/fitWord";

/**
 * C3.4c on iPhone: pose tabs and both dates show as soon as it opens
 * (PER-158). Weight, body fat and time apart below, then every date as a
 * thumbnail of the chosen pose. Used by the coach (C3.4c, purple) and by
 * the athlete's own compare (cyan).
 *
 * Brad, 15 Dec (second pass): one view switch with three views —
 * Overview (the two photos on the page), Side by side (full screen,
 * landscape: the container turns the screen) and Wipe. The photos aren't
 * buttons; each date opens a real list in a sheet, and the date last
 * opened is the side a thumbnail fills. The page only scrolls when its rows
 * can't fit, and a drag on the wipe only moves the wipe.
 */

export type CompareSide = {
  id: string;
  dateLabel: string;
  photo: CoachPhotoView | null;
};

export type CompareThumb = CompareSide & { selected: boolean };

export type CompareSlot = "left" | "right";

export type PhotoCompareProps = {
  /** "ready" with two or more sets; "single" with one. */
  state: ClientPhotosTabState | "single";
  /** The back link's label (the client's name; "Gallery" for the athlete). */
  clientName: string;
  clientFirst: string;
  pose: PhotosPose;
  mode: CompareMode;
  left: CompareSide | null;
  right: CompareSide | null;
  /** Every date, newest first. */
  dates: { id: string; dateLabel: string }[];
  strip: CompareStripView | null;
  thumbs: CompareThumb[];
  /** Wipe position, 0–1 (share of the left photo shown). */
  wipe: number;
  offline: boolean;
  /** Coach purple (default) or the athlete's cyan. */
  accent?: "trainer" | "primary";
  /** The line under the thumbnails; the coach's privacy line by default. */
  footnote?: string;
  /** "Compare needs two dates" body; the coach's wording by default. */
  singleBody?: string;
  onBack(): void;
  onPose(pose: PhotosPose): void;
  onMode(mode: CompareMode): void;
  onWipe(value: number): void;
  /** Put this date on that side (the other side's date swaps them). */
  onPick(side: CompareSlot, setId: string): void;
  onSwap(): void;
  onRetry(): void;
};

/** One colour in dark; in light, words and outlines each take their own. */
const useAccents = themed(({ color, edge }) => ({
  trainer: {
    line: color.$accentTrainerLine,
    text: color.$accentTrainerText,
    bright: color.$accentTrainerBright,
    dim: color.$accentTrainerDim,
    edge: edge("accentTrainer", 0.45),
  },
  primary: {
    line: color.$primaryLine,
    text: color.$primaryText,
    bright: color.$primaryBright,
    dim: color.$primaryDim,
    edge: edge("primary", 0.45),
  },
}));
type Accent = ReturnType<typeof useAccents>["trainer"];

const POSES: PhotosPose[] = ["Front", "Side", "Back"];
const MODES: CompareMode[] = ["overview", "side", "wipe"];
const MODE_LABEL = {
  overview: "coach:photos.overview",
  side: "coach:photos.sideBySide",
  wipe: "coach:photos.wipe",
} as const satisfies Record<CompareMode, string>;
const SLOTS: CompareSlot[] = ["left", "right"];

/** Drag across to move the line between the left and right photo. */
function Wipe(p: {
  height: number;
  left: CompareSide;
  right: CompareSide;
  pose: PhotosPose;
  wipe: number;
  accent: Accent;
  onWipe(value: number): void;
  /** True while a finger is on the wipe: the page holds still. */
  onWiping?(on: boolean): void;
}) {
  const t = useT();
  const [width, setWidth] = useState(0);
  const move = (e: GestureResponderEvent) => {
    if (width <= 0) return;
    p.onWipe(Math.min(1, Math.max(0, e.nativeEvent.locationX / width)));
  };
  const pct = Math.round(p.wipe * 100);
  return (
    <View
      height={p.height}
      borderRadius={12}
      overflow="hidden"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // The drag stays with the wipe; the page doesn't scroll from under it.
      onResponderTerminationRequest={() => false}
      onResponderGrant={(e) => {
        p.onWiping?.(true);
        move(e);
      }}
      onResponderMove={move}
      onResponderRelease={() => p.onWiping?.(false)}
      onResponderTerminate={() => p.onWiping?.(false)}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={t("coach:photos.wipeLabel", {
        left: p.left.dateLabel,
        right: p.right.dateLabel,
      })}
      accessibilityValue={{ min: 0, max: 100, now: pct, text: `${pct}%` }}
      accessibilityActions={[
        {
          name: "increment",
          label: t("coach:photos.moreOf", { date: p.left.dateLabel }),
        },
        {
          name: "decrement",
          label: t("coach:photos.moreOf", { date: p.right.dateLabel }),
        },
      ]}
      onAccessibilityAction={(e) =>
        p.onWipe(
          Math.min(
            1,
            Math.max(
              0,
              p.wipe + (e.nativeEvent.actionName === "increment" ? 0.1 : -0.1),
            ),
          ),
        )
      }
      testID="photo-compare-wipe"
    >
      <CoachPhotoTile
        photo={p.right.photo}
        label={`${t(POSE_NAME[p.pose])} · ${p.right.dateLabel}`}
        width={width || undefined}
        height={p.height}
        radius={0}
      />
      <View
        position="absolute"
        top={0}
        left={0}
        bottom={0}
        width={width * p.wipe}
        overflow="hidden"
        pointerEvents="none"
        testID="photo-compare-wipe-left"
      >
        <CoachPhotoTile
          photo={p.left.photo}
          label={`${t(POSE_NAME[p.pose])} · ${p.left.dateLabel}`}
          width={width || undefined}
          height={p.height}
          radius={0}
        />
      </View>
      <View
        position="absolute"
        top={0}
        bottom={0}
        left={width * p.wipe - 1}
        width={2}
        backgroundColor={p.accent.line}
        pointerEvents="none"
      />
    </View>
  );
}

export function PhotoComparePresenter(p: PhotoCompareProps) {
  const t = useT();
  const accent = useAccents()[p.accent ?? "trainer"];
  // The side whose date list is open in the sheet, if any.
  const [picking, setPicking] = useState<CompareSlot | null>(null);
  // The side a thumbnail fills: the date last opened (the later photo first).
  const [active, setActive] = useState<CompareSlot>("right");
  const ready = p.state === "ready" && p.left && p.right && p.strip;
  const openDates = (slot: CompareSlot) => {
    setActive(slot);
    setPicking(slot);
  };
  const shown = picking ?? active;
  const pickingSide = ready ? (shown === "left" ? p.left! : p.right!) : null;

  return (
    <View flex={1}>
      {ready && p.mode === "side" ? (
        // Two photos on black, like the photo viewer: dark in both modes,
        // with the status bar's light words.
        <ColourMode mode="dark">
          <ModeStatusBar mode="dark" />
          <LandscapeCompare {...p} onOpenDates={openDates} />
        </ColourMode>
      ) : (
        <ComparePage
          {...p}
          tone={accent}
          ready={!!ready}
          active={active}
          picking={picking}
          onOpenDates={openDates}
        />
      )}
      {ready ? (
        <BottomSheet
          visible={picking !== null}
          onClose={() => setPicking(null)}
          title={t(`coach:photos.${shown}.photo`)}
          accent={p.accent ?? "trainer"}
          height={60}
          testID="photo-compare-date-sheet"
        >
          <View testID={`photo-compare-${shown}-dates`}>
            {p.dates.map((d) => {
              const on = d.id === pickingSide?.id;
              return (
                <Pressable
                  key={d.id}
                  onPress={() => {
                    p.onPick(shown, d.id);
                    setPicking(null);
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  testID={`photo-compare-${shown}-dates-${d.id}`}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    minHeight={48}
                    gap={8}
                    borderBottomWidth={1}
                    borderBottomColor="$border"
                  >
                    <Text
                      flex={1}
                      fontFamily="$body"
                      fontSize={15}
                      color={on ? accent.bright : "$text"}
                    >
                      {d.dateLabel}
                    </Text>
                    {on ? <IconCheck size={16} color={accent.text} /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </BottomSheet>
      ) : null}
    </View>
  );
}

/** Overview, Side by side, Wipe: a segmented switch, all three on show. */
function ModeSwitch(p: {
  mode: CompareMode;
  accent: Accent;
  onMode(mode: CompareMode): void;
}) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      height={36}
      padding={3}
      borderRadius={10}
      backgroundColor="$surface2"
      accessibilityRole="tablist"
      testID="photo-compare-mode"
    >
      {MODES.map((m) => {
        const on = m === p.mode;
        return (
          <Pressable
            key={m}
            style={{ flex: 1 }}
            onPress={() => p.onMode(m)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            testID={`photo-compare-mode-${m}`}
          >
            <View
              flex={1}
              borderRadius={8}
              alignItems="center"
              justifyContent="center"
              backgroundColor={on ? p.accent.dim : "transparent"}
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color={on ? p.accent.bright : "$text2"}
                {...fitWord(t(MODE_LABEL[m]))}
              >
                {t(MODE_LABEL[m])}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A date that opens its list: the date and a chevron, as a real picker. */
function DateButton(p: {
  slot: CompareSlot;
  side: CompareSide;
  on: boolean;
  open: boolean;
  accent: Accent;
  onPress(): void;
}) {
  const t = useT();
  const chevron = usePalette().color.$text3;
  return (
    <Pressable
      style={{ flex: 1 }}
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={t(`coach:photos.${p.slot}.choose`, {
        date: p.side.dateLabel,
      })}
      accessibilityState={{ selected: p.on, expanded: p.open }}
      testID={`photo-compare-${p.slot}`}
    >
      <View
        height={40}
        paddingHorizontal={12}
        borderRadius={12}
        backgroundColor="$surface2"
        borderWidth={1}
        borderColor={p.on ? p.accent.edge : "transparent"}
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={6}
      >
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={13}
          color="$text"
          numberOfLines={1}
        >
          {p.side.dateLabel}
        </Text>
        <IconChevronD size={14} color={chevron} />
      </View>
    </Pressable>
  );
}

/**
 * Overview and Wipe: one screen that never scrolls. The photos take the
 * room left over, so the wipe's drag is never a page scroll.
 */
function ComparePage(
  p: PhotoCompareProps & {
    tone: Accent;
    ready: boolean;
    active: CompareSlot;
    picking: CompareSlot | null;
    onOpenDates(slot: CompareSlot): void;
  },
) {
  const t = useT();
  const insets = useSafeAreaInsets();
  const accent = p.tone;
  const [photoHeight, setPhotoHeight] = useState(0);
  const [viewHeight, setViewHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  // A native scroller can take a drifting drag from a child responder, so
  // the page stops scrolling while a finger is on the wipe.
  const [wiping, setWiping] = useState(false);
  const sideOf = (slot: CompareSlot) => (slot === "left" ? p.left! : p.right!);
  return (
    <ScreenShell
      template="pushed"
      title={t("coach:photos.compareTitle")}
      onBack={p.onBack}
      backLabel={t("coach:plans.backTo", { name: p.clientName })}
      backTestID="photo-compare-back"
      testID="photo-compare"
    >
      <View flex={1} paddingBottom={Math.max(insets.bottom, 12)}>
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20 }}
          // Fixed when it fits, so a wipe drag never scrolls the page; it
          // scrolls only when the rows can't fit (a small phone, offline,
          // larger Text Size) so nothing is cut off. The wipe keeps its drag.
          scrollEnabled={!wiping && contentHeight > viewHeight + 1}
          onLayout={(e: LayoutChangeEvent) =>
            setViewHeight(e.nativeEvent.layout.height)
          }
          onContentSizeChange={(_w: number, h: number) => setContentHeight(h)}
          showsVerticalScrollIndicator={false}
          testID="photo-compare-scroll"
        >
          {p.state === "loading" ? (
            <View paddingTop={24} alignItems="center">
              <LoadingSpinner size="sm" />
            </View>
          ) : !p.ready ? (
            <CompareState {...p} state={p.state} accentColor={accent.text} />
          ) : (
            <>
              {p.offline ? (
                <Note testID="photo-compare-offline">
                  {photosOfflineNote()}
                </Note>
              ) : null}
              <View marginTop={p.offline ? 10 : 0}>
                <ModeSwitch mode={p.mode} accent={accent} onMode={p.onMode} />
              </View>
              <View
                flexDirection="row"
                gap={4}
                marginTop={6}
                marginBottom={10}
                borderBottomWidth={1}
                borderBottomColor="$hairline"
                accessibilityRole="tablist"
              >
                {POSES.map((pose) => {
                  const on = pose === p.pose;
                  return (
                    <Pressable
                      key={pose}
                      onPress={() => p.onPose(pose)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: on }}
                      testID={`photo-compare-pose-${pose}`}
                    >
                      <View
                        height={36}
                        paddingHorizontal={14}
                        justifyContent="center"
                        borderBottomWidth={2}
                        borderBottomColor={on ? accent.line : "transparent"}
                      >
                        <Text
                          fontFamily="$body"
                          fontWeight="600"
                          fontSize={13.5}
                          color={on ? "$text" : "$text3"}
                        >
                          {t(POSE_NAME[pose])}
                        </Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
              <View
                flex={1}
                minHeight={140}
                onLayout={(e: LayoutChangeEvent) =>
                  setPhotoHeight(e.nativeEvent.layout.height)
                }
                testID="photo-compare-photos"
              >
                {p.mode === "wipe" ? (
                  <Wipe
                    height={photoHeight}
                    left={p.left!}
                    right={p.right!}
                    pose={p.pose}
                    wipe={p.wipe}
                    accent={accent}
                    onWipe={p.onWipe}
                    onWiping={setWiping}
                  />
                ) : (
                  <View flexDirection="row" gap={8}>
                    {SLOTS.map((slot) => {
                      const side = sideOf(slot);
                      return (
                        <View
                          key={slot}
                          flex={1}
                          borderRadius={14}
                          borderWidth={2}
                          borderColor={
                            p.active === slot ? accent.line : "transparent"
                          }
                          testID={`photo-compare-tile-${slot}`}
                        >
                          <CoachPhotoTile
                            photo={side.photo}
                            label={`${t(POSE_NAME[p.pose])} · ${side.dateLabel}`}
                            height={Math.max(0, photoHeight - 4)}
                            radius={12}
                            testID={`photo-compare-side-${side.id}`}
                          />
                        </View>
                      );
                    })}
                  </View>
                )}
              </View>
              <View flexDirection="row" gap={8} marginTop={8}>
                <DateButton
                  slot="left"
                  side={p.left!}
                  on={p.active === "left"}
                  open={p.picking === "left"}
                  accent={accent}
                  onPress={() => p.onOpenDates("left")}
                />
                <SwapButton accent={accent} onSwap={p.onSwap} />
                <DateButton
                  slot="right"
                  side={p.right!}
                  on={p.active === "right"}
                  open={p.picking === "right"}
                  accent={accent}
                  onPress={() => p.onOpenDates("right")}
                />
              </View>
              <View marginTop={10}>
                <CompareStripRow strip={p.strip!} />
              </View>
              <PhotosEyebrow
                title={t("coach:photos.allDates", { count: p.thumbs.length })}
                marginTop={8}
              />
              <Text
                marginTop={-4}
                marginBottom={6}
                fontFamily="$body"
                fontSize={11.5}
                lineHeight={16}
                color="$text3"
                testID="photo-compare-hint"
              >
                {t(`coach:photos.${p.active}.hint`)}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ flexGrow: 0 }}
                contentContainerStyle={{ gap: 6 }}
              >
                {p.thumbs.map((thumb) => (
                  <Pressable
                    key={thumb.id}
                    onPress={() => p.onPick(p.active, thumb.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: thumb.selected }}
                    accessibilityLabel={t(`coach:photos.${p.active}.show`, {
                      date: thumb.dateLabel,
                    })}
                    testID={`photo-compare-thumb-${thumb.id}`}
                  >
                    <View
                      borderRadius={9}
                      borderWidth={1}
                      borderColor={thumb.selected ? accent.line : "transparent"}
                    >
                      <CoachPhotoTile
                        photo={thumb.photo}
                        label={thumb.dateLabel}
                        width={48}
                        height={62}
                        radius={8}
                      />
                    </View>
                  </Pressable>
                ))}
              </ScrollView>
              <Text
                marginTop={8}
                fontFamily="$body"
                fontSize={11.5}
                lineHeight={16}
                color="$text3"
              >
                {p.footnote ??
                  t("coach:photos.footnote", { name: p.clientFirst })}
              </Text>
            </>
          )}
        </ScrollView>
      </View>
    </ScreenShell>
  );
}

function SwapButton(p: { accent: Accent; onSwap(): void }) {
  const t = useT();
  return (
    <Pressable
      onPress={p.onSwap}
      accessibilityRole="button"
      accessibilityLabel={t("coach:photos.swap")}
      testID="photo-compare-swap"
    >
      <View
        width={44}
        height={40}
        borderRadius={12}
        backgroundColor="$surface2"
        alignItems="center"
        justifyContent="center"
      >
        <Text
          fontFamily="$body"
          fontWeight="700"
          fontSize={16}
          color={p.accent.bright}
        >
          ⇄
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * Side by side: the two photos fill a landscape screen, each date over its
 * photo (tap it for the date list), the pose bottom left, close top left.
 * Close goes back to the Overview. Each photo can be dragged, pinched and
 * double-tapped back, since a portrait photo doesn't fit a landscape half
 * (Brad, 15 Dec).
 */
function LandscapeCompare(
  p: PhotoCompareProps & { onOpenDates(slot: CompareSlot): void },
) {
  const t = useT();
  const { color } = usePalette();
  const tone = useAccents()[p.accent ?? "trainer"];
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const half = width / 2;
  return (
    <View
      flex={1}
      flexDirection="row"
      backgroundColor="$bg"
      testID="photo-compare-landscape"
    >
      {SLOTS.map((slot) => {
        const side = slot === "left" ? p.left! : p.right!;
        return (
          <View key={slot} width={half} height={height}>
            <PanZoomPhoto
              key={`${side.id}-${p.pose}`}
              photo={side.photo}
              label={`${t(POSE_NAME[p.pose])} · ${side.dateLabel}`}
              width={half}
              height={height}
              testID={`photo-compare-landscape-${slot}-photo`}
            />
            <View
              position="absolute"
              pointerEvents="box-none"
              top={insets.top + 12}
              left={0}
              right={0}
              alignItems="center"
            >
              <Pressable
                onPress={() => p.onOpenDates(slot)}
                accessibilityRole="button"
                accessibilityLabel={t(`coach:photos.${slot}.choose`, {
                  date: side.dateLabel,
                })}
                hitSlop={10}
                testID={`photo-compare-landscape-${slot}`}
              >
                <View
                  flexDirection="row"
                  alignItems="center"
                  gap={6}
                  paddingHorizontal={12}
                  height={32}
                  borderRadius={9999}
                  backgroundColor="rgba(0,0,0,0.45)"
                >
                  <Text
                    fontFamily="$body"
                    fontWeight="600"
                    fontSize={15}
                    color="$text"
                  >
                    {side.dateLabel}
                  </Text>
                  <IconChevronD size={14} color={color.$text} />
                </View>
              </Pressable>
            </View>
          </View>
        );
      })}
      <View
        position="absolute"
        pointerEvents="box-none"
        top={insets.top + 12}
        left={Math.max(insets.left, 16)}
      >
        <Pressable
          onPress={() => p.onMode("overview")}
          accessibilityRole="button"
          accessibilityLabel={t("coach:photos.closeSide")}
          hitSlop={10}
          testID="photo-compare-landscape-close"
        >
          <View
            width={40}
            height={40}
            borderRadius={9999}
            backgroundColor="rgba(0,0,0,0.45)"
            alignItems="center"
            justifyContent="center"
          >
            <IconX size={20} color={color.$text} />
          </View>
        </Pressable>
      </View>
      <View
        position="absolute"
        pointerEvents="box-none"
        bottom={Math.max(insets.bottom, 16)}
        left={Math.max(insets.left, 16)}
        flexDirection="row"
        gap={6}
        accessibilityRole="tablist"
      >
        {POSES.map((pose) => {
          const on = pose === p.pose;
          return (
            <Pressable
              key={pose}
              onPress={() => p.onPose(pose)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              hitSlop={6}
              testID={`photo-compare-landscape-pose-${pose}`}
            >
              <View
                paddingHorizontal={10}
                height={30}
                borderRadius={9999}
                justifyContent="center"
                backgroundColor={on ? "rgba(0,0,0,0.6)" : "transparent"}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="700"
                  fontSize={13}
                  letterSpacing={1}
                  textTransform="uppercase"
                  color={on ? "$text" : "$text2"}
                >
                  {t(POSE_NAME[pose])}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <View
        position="absolute"
        pointerEvents="box-none"
        bottom={Math.max(insets.bottom, 16)}
        right={Math.max(insets.right, 16)}
      >
        <SwapButton accent={tone} onSwap={p.onSwap} />
      </View>
    </View>
  );
}

/** ⚠ "Compare needs two dates" is not on the canvas — Brad to confirm. */
function CompareState(
  p: PhotoCompareProps & {
    state: Exclude<PhotoCompareProps["state"], "loading">;
    accentColor: string;
  },
) {
  const t = useT();
  const copy =
    p.state === "single" || p.state === "ready"
      ? {
          title: t("coach:photos.twoDates"),
          body:
            p.singleBody ?? t("coach:photos.oneSet", { name: p.clientFirst }),
        }
      : PHOTOS_STATE_COPY[p.state](p.clientFirst);
  return (
    <View paddingTop={16} gap={6} testID={`photo-compare-state-${p.state}`}>
      <Text fontFamily="$body" fontWeight="600" fontSize={15} color="$text">
        {copy.title}
      </Text>
      <Text fontFamily="$body" fontSize={13} lineHeight={18} color="$text3">
        {copy.body}
      </Text>
      {p.state === "error" || p.state === "offline_empty" ? (
        <Pressable
          onPress={p.onRetry}
          accessibilityRole="button"
          hitSlop={10}
          testID="photo-compare-retry"
          style={{ alignSelf: "flex-start", marginTop: 6 }}
        >
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={13}
            color={p.accentColor}
          >
            {t("tryAgain")}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
