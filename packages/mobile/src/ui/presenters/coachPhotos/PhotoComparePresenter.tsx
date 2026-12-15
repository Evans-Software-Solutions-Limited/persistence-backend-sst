import { useState } from "react";
import {
  Pressable,
  ScrollView,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from "react-native";
import { Text, View } from "@tamagui/core";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { IconCheck } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import type { CompareMode } from "@/domain/models/coachProgressPhotos";
import { BackLink, Note } from "@/ui/presenters/coachForms/kit";
import {
  CoachPhotoTile,
  CompareStripRow,
  PhotosEyebrow,
  type CoachPhotoView,
  type CompareStripView,
} from "./kit";
import {
  PHOTOS_OFFLINE_NOTE,
  PHOTOS_STATE_COPY,
  type ClientPhotosTabState,
  type PhotosPose,
} from "./ClientPhotosTabPresenter";

/**
 * C3.4c on iPhone: pose tabs and both date pickers show as soon as it opens
 * (PER-158); side by side, or drag to wipe from one to the other. Weight,
 * body fat and time apart below, then every date as a thumbnail of the
 * chosen pose.
 *
 * Brad, 15 Dec ("comparing doesn't let me click side by side"): the photos
 * are placed where they are put, not re-sorted. Tap a photo (or the date
 * under it) to choose that side: it is highlighted, its date list opens,
 * and a thumbnail fills it. Picking the other side's date swaps the two, as
 * does ⇄. Used by the coach (C3.4c, purple) and by the athlete's own
 * compare (cyan).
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

const ACCENTS = {
  trainer: {
    base: "$accentTrainer",
    bright: "$accentTrainerBright",
    dim: "$accentTrainerDim",
    hex: color.$accentTrainer,
    edge: "rgba(167,139,250,0.45)",
  },
  primary: {
    base: "$primary",
    bright: "$primaryBright",
    dim: "$primaryDim",
    hex: color.$primary,
    edge: "rgba(34,211,238,0.45)",
  },
} as const;
type Accent = (typeof ACCENTS)[keyof typeof ACCENTS];

const POSES: PhotosPose[] = ["Front", "Side", "Back"];
const MODE_LABEL: Record<CompareMode, string> = {
  side: "Side by side",
  wipe: "Wipe",
};
const SLOT_LABEL: Record<CompareSlot, string> = {
  left: "Left",
  right: "Right",
};
const SLOTS: CompareSlot[] = ["left", "right"];
const PHOTO_HEIGHT = 300;

function OptionList(p: {
  options: { id: string; label: string }[];
  selected: string;
  onPick(id: string): void;
  accent: Accent;
  testID: string;
}) {
  return (
    <View
      marginTop={6}
      paddingHorizontal={12}
      borderRadius={12}
      backgroundColor="$surface2"
      testID={p.testID}
    >
      {p.options.map((o) => {
        const on = o.id === p.selected;
        return (
          <Pressable
            key={o.id}
            onPress={() => p.onPick(o.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            testID={`${p.testID}-${o.id}`}
          >
            <View
              flexDirection="row"
              alignItems="center"
              minHeight={44}
              gap={8}
            >
              <Text
                flex={1}
                fontFamily="$body"
                fontSize={14}
                color={on ? p.accent.bright : "$text"}
              >
                {o.label}
              </Text>
              {on ? <IconCheck size={14} color={p.accent.hex} /> : null}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Drag across to move the line between the left and right photo. */
function Wipe(p: {
  left: CompareSide;
  right: CompareSide;
  pose: PhotosPose;
  wipe: number;
  accent: Accent;
  onWipe(value: number): void;
}) {
  const [width, setWidth] = useState(0);
  const move = (e: GestureResponderEvent) => {
    if (width <= 0) return;
    p.onWipe(Math.min(1, Math.max(0, e.nativeEvent.locationX / width)));
  };
  const pct = Math.round(p.wipe * 100);
  return (
    <View
      height={PHOTO_HEIGHT}
      borderRadius={12}
      overflow="hidden"
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      // The drag stays with the wipe; the page doesn't scroll from under it.
      onResponderTerminationRequest={() => false}
      onResponderGrant={move}
      onResponderMove={move}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={`Wipe between ${p.left.dateLabel} and ${p.right.dateLabel}`}
      accessibilityValue={{ min: 0, max: 100, now: pct, text: `${pct}%` }}
      accessibilityActions={[
        { name: "increment", label: `More of ${p.left.dateLabel}` },
        { name: "decrement", label: `More of ${p.right.dateLabel}` },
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
        label={`${p.pose} · ${p.right.dateLabel}`}
        width={width || undefined}
        height={PHOTO_HEIGHT}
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
          label={`${p.pose} · ${p.left.dateLabel}`}
          width={width || undefined}
          height={PHOTO_HEIGHT}
          radius={0}
        />
      </View>
      <View
        position="absolute"
        top={0}
        bottom={0}
        left={width * p.wipe - 1}
        width={2}
        backgroundColor={p.accent.base}
        pointerEvents="none"
      />
    </View>
  );
}

export function PhotoComparePresenter(p: PhotoCompareProps) {
  const insets = useSafeAreaInsets();
  const accent = ACCENTS[p.accent ?? "trainer"];
  const [menu, setMenu] = useState<"mode" | CompareSlot | null>(null);
  // The side a thumbnail fills; tapping a photo or its date chooses it.
  const [active, setActive] = useState<CompareSlot>("left");
  const toggle = (m: "mode" | CompareSlot) =>
    setMenu((cur) => (cur === m ? null : m));
  const choose = (slot: CompareSlot) => {
    setActive(slot);
    toggle(slot);
  };
  const ready = p.state === "ready" && p.left && p.right && p.strip;
  const sideOf = (slot: CompareSlot) => (slot === "left" ? p.left! : p.right!);

  return (
    <View flex={1} paddingTop={insets.top} testID="photo-compare">
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingHorizontal={10}
        height={52}
      >
        <BackLink
          label={p.clientName}
          onPress={p.onBack}
          testID="photo-compare-back"
        />
        {ready ? (
          <Pressable
            onPress={() => toggle("mode")}
            accessibilityRole="button"
            accessibilityLabel={`Compare view: ${MODE_LABEL[p.mode]}`}
            testID="photo-compare-mode"
          >
            <View
              height={36}
              paddingHorizontal={14}
              borderRadius={9999}
              borderWidth={1}
              borderColor={accent.edge}
              backgroundColor={accent.dim}
              justifyContent="center"
            >
              <Text
                fontFamily="$body"
                fontWeight="600"
                fontSize={13}
                color={accent.bright}
              >
                {`${MODE_LABEL[p.mode]} ▾`}
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: Math.max(insets.bottom, 16) + 104,
        }}
      >
        {menu === "mode" ? (
          <OptionList
            options={(["side", "wipe"] as const).map((m) => ({
              id: m,
              label: MODE_LABEL[m],
            }))}
            selected={p.mode}
            onPick={(id) => {
              p.onMode(id as CompareMode);
              setMenu(null);
            }}
            accent={accent}
            testID="photo-compare-modes"
          />
        ) : null}
        {p.state === "loading" ? (
          <View paddingTop={24} alignItems="center">
            <LoadingSpinner size="sm" />
          </View>
        ) : !ready ? (
          <CompareState {...p} state={p.state} accentColor={accent.base} />
        ) : (
          <>
            {p.offline ? (
              <Note testID="photo-compare-offline">{PHOTOS_OFFLINE_NOTE}</Note>
            ) : null}
            <View
              flexDirection="row"
              gap={4}
              marginTop={p.offline ? 12 : 0}
              marginBottom={12}
              borderBottomWidth={1}
              borderBottomColor="rgba(255,255,255,0.08)"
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
                      borderBottomColor={on ? accent.hex : "transparent"}
                    >
                      <Text
                        fontFamily="$body"
                        fontWeight="600"
                        fontSize={13.5}
                        color={on ? "$text" : "$text3"}
                      >
                        {pose}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {p.mode === "side" ? (
              <View flexDirection="row" gap={8}>
                {SLOTS.map((slot) => {
                  const side = sideOf(slot);
                  const on = active === slot;
                  return (
                    <Pressable
                      key={slot}
                      style={{ flex: 1 }}
                      onPress={() => choose(slot)}
                      accessibilityRole="button"
                      accessibilityLabel={`${SLOT_LABEL[slot]} photo, ${p.pose} · ${side.dateLabel}. Choose another date`}
                      accessibilityState={{
                        selected: on,
                        expanded: menu === slot,
                      }}
                      testID={`photo-compare-tile-${slot}`}
                    >
                      <View
                        borderRadius={14}
                        borderWidth={2}
                        borderColor={on ? accent.base : "transparent"}
                      >
                        <CoachPhotoTile
                          photo={side.photo}
                          label={`${p.pose} · ${side.dateLabel}`}
                          height={PHOTO_HEIGHT}
                          radius={12}
                          testID={`photo-compare-side-${side.id}`}
                        />
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Wipe
                left={p.left!}
                right={p.right!}
                pose={p.pose}
                wipe={p.wipe}
                accent={accent}
                onWipe={p.onWipe}
              />
            )}
            <View flexDirection="row" gap={8} marginTop={8}>
              {SLOTS.map((slot, i) => {
                const side = sideOf(slot);
                const on = active === slot;
                const button = (
                  <Pressable
                    key={slot}
                    style={{ flex: 1 }}
                    onPress={() => choose(slot)}
                    accessibilityRole="button"
                    accessibilityLabel={`${SLOT_LABEL[slot]} date: ${side.dateLabel}`}
                    accessibilityState={{
                      selected: on,
                      expanded: menu === slot,
                    }}
                    testID={`photo-compare-${slot}`}
                  >
                    <View
                      height={40}
                      borderRadius={12}
                      backgroundColor="$surface2"
                      borderWidth={1}
                      borderColor={on ? accent.edge : "transparent"}
                      alignItems="center"
                      justifyContent="center"
                    >
                      <Text
                        fontFamily="$body"
                        fontWeight="600"
                        fontSize={13}
                        color="$text"
                      >
                        {`${side.dateLabel} ▾`}
                      </Text>
                    </View>
                  </Pressable>
                );
                if (i === 0) return button;
                return [
                  <Pressable
                    key="swap"
                    onPress={p.onSwap}
                    accessibilityRole="button"
                    accessibilityLabel="Swap the two photos"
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
                        color={accent.bright}
                      >
                        ⇄
                      </Text>
                    </View>
                  </Pressable>,
                  button,
                ];
              })}
            </View>
            {menu === "left" || menu === "right" ? (
              <OptionList
                options={p.dates.map((d) => ({
                  id: d.id,
                  label: d.dateLabel,
                }))}
                selected={sideOf(menu).id}
                onPick={(id) => {
                  p.onPick(menu, id);
                  setMenu(null);
                }}
                accent={accent}
                testID={`photo-compare-${menu}-dates`}
              />
            ) : null}
            <View marginTop={12}>
              <CompareStripRow strip={p.strip!} />
            </View>
            <PhotosEyebrow
              title={`All dates · ${p.thumbs.length} sets`}
              marginTop={10}
            />
            <Text
              marginTop={-4}
              marginBottom={8}
              fontFamily="$body"
              fontSize={11.5}
              lineHeight={16}
              color="$text3"
              testID="photo-compare-hint"
            >
              {`Tap a photo, then a date, to change it. Filling the ${SLOT_LABEL[active].toLowerCase()} photo.`}
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {p.thumbs.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => p.onPick(active, t.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: t.selected }}
                  accessibilityLabel={`${t.dateLabel}: show on the ${SLOT_LABEL[active].toLowerCase()}`}
                  testID={`photo-compare-thumb-${t.id}`}
                >
                  <View
                    borderRadius={9}
                    borderWidth={1}
                    borderColor={t.selected ? accent.base : "transparent"}
                  >
                    <CoachPhotoTile
                      photo={t.photo}
                      label={t.dateLabel}
                      width={48}
                      height={62}
                      radius={8}
                    />
                  </View>
                </Pressable>
              ))}
            </ScrollView>
            <Text
              marginTop={10}
              fontFamily="$body"
              fontSize={11.5}
              lineHeight={16}
              color="$text3"
            >
              {p.footnote ??
                `Only ${p.clientFirst} and your other coaches see these. They disappear for you if coaching ends.`}
            </Text>
          </>
        )}
      </ScrollView>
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
  const copy =
    p.state === "single" || p.state === "ready"
      ? {
          title: "Compare needs two dates",
          body:
            p.singleBody ?? `${p.clientFirst} has one set of photos so far.`,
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
            Try again
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
