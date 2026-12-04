import { useEffect } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { BottomSheet, Btn, IconBtn } from "@/ui/components/foundation";
import { toneHex } from "@/ui/components/foundation/tones";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import { IconBack, IconPlus, IconSparkles } from "@/ui/components/icons";
import { foodOwnServing, scaleFoodMacros } from "@/domain/services";
import type { Food, MealSlot } from "@/domain/models/nutrition";
import {
  AiDraftConfirmPresenter,
  type AiDraftItem,
} from "./AiDraftConfirmPresenter";

/**
 * <SnapAISheetPresenter> — M9.5 Tier B AI photo recognition sheet
 * (fuel-sheets.jsx SnapSheet). State machine: recognizing → confirm →
 * added, plus an `error` state for 422/503 failures and a `permission` state
 * when camera access was refused. PER-165 (Brad, 2 Dec): the capture stage
 * (camera frame, shutter, library button, framing hint) is gone — the camera
 * or library opens from the entry point's one tap, before this sheet. Pure:
 * all state/handlers are props; the container owns the AI call and the
 * per-item log commands. The confirm/added
 * stages delegate to the shared <AiDraftConfirmPresenter> — the same UI the
 * Quick-add free-text ("Or describe it…") flow uses.
 *
 * PER-175 (canvas N2b): the sheet's own header is the gold
 * "SNAP · AI · PREMIUM+" eyebrow — the only gold in the flow — over "We found
 * 3 foods" once the plate is read. Everything else is cyan or neutral. "Add
 * missing" switches to a `search` stage; a picked food joins the same draft
 * and the sheet returns to the review rows.
 *
 * Implements: specs/13-nutrition-tracking/design.md § Revised 2026-07-03
 *             › Mobile flow (SnapAISheet)
 *             specs/13-nutrition-tracking/tasks.md T-13.11.1
 */

export type SnapStage =
  | "permission"
  | "recognizing"
  | "confirm"
  | "added"
  | "search"
  | "error";

/** A draft item in the confirm stage — the AI item + its keep/edit UI state. */
export type SnapDraftItem = AiDraftItem;

export type SnapAISheetProps = {
  visible: boolean;
  onClose: () => void;
  stage: SnapStage;
  /** True when the device is offline — the permission stage shows the
   * offline copy instead of its camera buttons. */
  offline: boolean;
  /** Permission stage: ask for camera access again, then open the camera. */
  onRequestPermission: () => void;
  /** Permission stage: open the photo library instead. */
  onPickFromLibrary: () => void;
  /** Draft items for the confirm/added stages. */
  items: readonly SnapDraftItem[];
  onEditGrams: (index: number, grams: number) => void;
  /** Sum of kept (on: true) items' kcal — container-computed. */
  totalKcal: number;
  slot: MealSlot;
  onSlotChange: (slot: MealSlot) => void;
  onConfirm: () => void;
  /** True while the confirm is in flight — disables the Log button. */
  confirming?: boolean;
  /** Review stage: "Add missing" opens food search. */
  onAddMissing: () => void;
  /** Search stage ("Add missing"). */
  query: string;
  onQueryChange: (q: string) => void;
  results: readonly Food[];
  isSearching: boolean;
  /** Adds the food to the draft and returns to the review rows. */
  onPickFood: (food: Food) => void;
  /** Back to the review rows without adding anything. */
  onCloseSearch: () => void;
  errorMessage: string | null;
  onRetry: () => void;
  onChooseAnother: () => void;
  testID?: string;
};

function RecognizingOverlay() {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [pulse]);

  const dotStyle = useAnimatedStyle(() => ({
    opacity: 0.3 + pulse.value * 0.7,
    transform: [{ scale: 0.8 + pulse.value * 0.2 }],
  }));

  return (
    <View
      position="absolute"
      inset={0}
      backgroundColor="rgba(0,0,0,0.4)"
      alignItems="center"
      justifyContent="center"
      gap={10}
      testID="snap-recognizing"
    >
      <View flexDirection="row" alignItems="center" gap={6}>
        <IconSparkles size={18} color={toneHex("primary").base} />
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={14}
          color="$primary"
        >
          Recognizing…
        </Text>
      </View>
      <View flexDirection="row" gap={4}>
        {[0, 1, 2].map((i) => (
          <Animated.View
            key={i}
            style={[
              {
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: toneHex("primary").base,
              },
              dotStyle,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

function PermissionStage({
  offline,
  onRequestPermission,
  onPickFromLibrary,
}: Pick<
  SnapAISheetProps,
  "offline" | "onRequestPermission" | "onPickFromLibrary"
>) {
  if (offline) {
    return (
      <View gap={16} testID="snap-offline">
        <Text fontFamily="$body" fontSize={14} color="$text2">
          Snap needs a connection — try Quick Add instead.
        </Text>
      </View>
    );
  }

  return (
    <View gap={16} testID="snap-permission">
      <Text fontFamily="$body" fontSize={14} color="$text2">
        Persistence needs camera access to snap a photo of your meal.
      </Text>
      <Btn
        variant="filled"
        tone="primary"
        size="lg"
        full
        onPress={onRequestPermission}
        testID="snap-grant"
      >
        Enable camera
      </Btn>
      <Btn
        variant="outline"
        tone="primary"
        size="md"
        full
        onPress={onPickFromLibrary}
        testID="snap-pick-library-no-permission"
      >
        Choose from library instead
      </Btn>
    </View>
  );
}

/** The sheet's header: the gold Premium+ eyebrow, then the stage's title. */
function SnapHeader({ title }: { title: string }) {
  return (
    <View gap={6} testID="snap-header">
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={11}
        lineHeight={14}
        letterSpacing={2.6}
        textTransform="uppercase"
        color="$gold"
        testID="snap-premium-eyebrow"
      >
        Snap · AI · Premium+
      </Text>
      <Text
        fontFamily="$display"
        fontWeight="700"
        fontSize={22}
        lineHeight={28}
        color="$text"
        accessibilityRole="header"
        testID="snap-title"
      >
        {title}
      </Text>
    </View>
  );
}

function foundTitle(count: number): string {
  return `We found ${count} ${count === 1 ? "food" : "foods"}`;
}

function SearchResultRow({
  food,
  onPick,
}: {
  food: Food;
  onPick: (food: Food) => void;
}) {
  // PER-100: the food's own serving, as Quick add's search shows it.
  const serving = foodOwnServing(food);
  const kcal = scaleFoodMacros(food, serving.multiplier).kcal;
  return (
    <Pressable
      onPress={() => onPick(food)}
      testID={`snap-search-result-${food.id}`}
      accessibilityRole="button"
      accessibilityLabel={`Add ${food.name}`}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="rgba(255,255,255,0.06)"
      >
        <View flex={1} minWidth={0} gap={2}>
          <Text
            fontFamily="$body"
            fontWeight="500"
            fontSize={15}
            color="$text"
            numberOfLines={1}
          >
            {food.name}
          </Text>
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {`${food.brand ? `${food.brand} · ` : ""}${serving.label} · ${kcal} kcal`}
          </Text>
        </View>
        <IconPlus size={16} color={toneHex("primary").base} />
      </View>
    </Pressable>
  );
}

function SearchStage({
  query,
  onQueryChange,
  results,
  isSearching,
  onPickFood,
  onCloseSearch,
}: Pick<
  SnapAISheetProps,
  | "query"
  | "onQueryChange"
  | "results"
  | "isSearching"
  | "onPickFood"
  | "onCloseSearch"
>) {
  const hint =
    query.trim().length < 2
      ? "Type at least 2 characters to search."
      : isSearching && results.length === 0
        ? "Searching…"
        : results.length === 0
          ? "No foods found. Try a different search."
          : null;
  return (
    <View gap={12} testID="snap-search">
      <View flexDirection="row" alignItems="center" gap={10}>
        <IconBtn
          icon={<IconBack size={18} />}
          tone="neutral"
          onPress={onCloseSearch}
          testID="snap-search-back"
          accessibilityLabel="Back to the foods found"
        />
        <View flex={1}>
          <SearchBar
            placeholder="Search foods…"
            value={query}
            onChangeText={onQueryChange}
            testID="snap-search-input"
          />
        </View>
      </View>
      {hint ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="snap-search-hint"
        >
          {hint}
        </Text>
      ) : (
        <View>
          {results.map((food) => (
            <SearchResultRow key={food.id} food={food} onPick={onPickFood} />
          ))}
        </View>
      )}
    </View>
  );
}

export function SnapAISheetPresenter(props: SnapAISheetProps) {
  const {
    visible,
    onClose,
    stage,
    offline,
    onRequestPermission,
    onPickFromLibrary,
    items,
    onEditGrams,
    totalKcal,
    slot,
    onSlotChange,
    onConfirm,
    confirming,
    errorMessage,
    onRetry,
    onChooseAnother,
    onAddMissing,
    testID = "snap-sheet",
  } = props;
  const reviewing = stage === "confirm" || stage === "added";

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={86}
      testID={testID}
    >
      <SnapHeader
        title={
          reviewing
            ? foundTitle(items.filter((i) => !i.foodId).length)
            : stage === "search"
              ? "Add a missing food"
              : "AI photo recognition"
        }
      />
      <View height={14} />
      {stage === "permission" ? (
        <PermissionStage
          offline={offline}
          onRequestPermission={onRequestPermission}
          onPickFromLibrary={onPickFromLibrary}
        />
      ) : stage === "recognizing" ? (
        <View gap={14}>
          <View
            borderRadius={16}
            overflow="hidden"
            backgroundColor="$bg"
            borderColor="$border2"
            borderWidth={1}
            style={{ aspectRatio: 4 / 3, position: "relative" }}
          >
            <RecognizingOverlay />
          </View>
        </View>
      ) : stage === "search" ? (
        <SearchStage
          query={props.query}
          onQueryChange={props.onQueryChange}
          results={props.results}
          isSearching={props.isSearching}
          onPickFood={props.onPickFood}
          onCloseSearch={props.onCloseSearch}
        />
      ) : reviewing ? (
        <AiDraftConfirmPresenter
          items={items}
          onEditGrams={onEditGrams}
          totalKcal={totalKcal}
          slot={slot}
          onSlotChange={onSlotChange}
          onConfirm={onConfirm}
          added={stage === "added"}
          confirming={confirming}
          onAddMissing={onAddMissing}
          note="Portions are estimated from the photo. Check them before you log."
          testID="snap-confirm"
        />
      ) : (
        <View gap={16} testID="snap-error">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            {errorMessage ??
              "Couldn't read this photo — try Quick Add instead."}
          </Text>
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={onRetry}
            testID="snap-error-retry"
          >
            Retry
          </Btn>
          <Btn
            variant="outline"
            tone="primary"
            size="md"
            full
            onPress={onChooseAnother}
            testID="snap-error-choose-another"
          >
            Choose another photo
          </Btn>
        </View>
      )}
    </BottomSheet>
  );
}
