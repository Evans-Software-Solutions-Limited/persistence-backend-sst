import { t } from "@persistence/i18n";
import { useEffect, useState } from "react";
import { Pressable, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { Text, View } from "@tamagui/core";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { BottomSheet, Btn, IconBtn } from "@/ui/components/foundation";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { SearchBar } from "@/ui/components/composite/SearchBar";
import {
  IconBack,
  IconEdit,
  IconPlus,
  IconSparkles,
  IconSwap,
  IconX,
} from "@/ui/components/icons";
import { foodOwnServing, scaleFoodMacros } from "@/domain/services";
import type { AiFoodItem, Food } from "@/domain/models/nutrition";
import type { MealChoice } from "./MealPickerPresenter";
import {
  AiDraftConfirmPresenter,
  isFoundItem,
  type AiDraftItem,
} from "./AiDraftConfirmPresenter";
import {
  AiAmountEditorPresenter,
  type AiAmountEditorProps,
} from "./AiAmountEditorPresenter";
import { plainNumber } from "@/shared/utils/locale";
import { useT } from "@/ui/hooks/useT";
import { ColourMode, usePalette } from "@/ui/theme/ColourMode";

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
 * PER-174 (canvas N2b): the photo sits at the top with the AI's labelled
 * boxes; the "Meal" field picks one of Your meals; no stage says "AI photo
 * recognition" any more.
 *
 * PER-175 (canvas N2b): the sheet's own header is the gold
 * "SNAP · AI · PREMIUM+" eyebrow — the only gold in the flow — over "We found
 * 3 foods" once the plate is read. Everything else is cyan or neutral. "Add
 * missing" switches to a `search` stage; a picked food joins the same draft
 * and the sheet returns to the review rows.
 *
 * Brad, 15 Dec: each review row has a tick (unticked rows dim, on the photo
 * too, and aren't logged or counted in the title); the "120 g ⌄" pill opens
 * the `amount` stage (<AiAmountEditorPresenter>); tapping a food's name
 * opens the `fix` stage ("What is it?", Brad, 27 Dec): the typed food is
 * estimated again for that row, or an exact food is picked below it, with
 * "Keep as AI estimate".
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
  | "amount"
  | "fix"
  | "error";

/** The photo as the sheet shows it: a data URI and its size, when known. */
export type SnapPhotoView = { uri: string; width?: number; height?: number };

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
  /** PER-174: Your meals, the picked one's key, and the pick. */
  meals: readonly MealChoice[];
  mealKey: string;
  onMealChange: (key: string) => void;
  /** PER-174 (canvas N2b): the photo being read, shown at the top with the
   * AI's labelled boxes once the plate is read. Null before there is one. */
  photo: SnapPhotoView | null;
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
  /** Back to the review rows without changing anything (search and fix). */
  onCloseSearch: () => void;
  /** Review rows: tick / untick, open the amount editor, open the fix. */
  onToggle: (index: number) => void;
  onOpenAmount: (index: number) => void;
  onFixFood: (index: number) => void;
  /** Amount stage: the editor, or null outside it. */
  amountEditor: Omit<AiAmountEditorProps, "testID"> | null;
  /** Fix stage: the AI's name for the row being fixed. */
  fixName: string;
  /** Fix stage: true when the row is already a corrected food. */
  fixReplaced: boolean;
  /** Fix stage: leave the row as the AI's estimate (undoing a correction). */
  onKeepAi: () => void;
  /** Fix stage: rename the AI estimate to the typed food, calories unchanged.
   * Offered only when the AI can't be asked and no food matches. */
  onRename: (name: string) => void;
  /** Fix stage: have the AI estimate the typed food for this row only. */
  onDescribe: () => void;
  /** Fix stage: that estimate is on its way. */
  describing: boolean;
  /** Fix stage: why it didn't change the row. */
  describeError: string | null;
  errorMessage: string | null;
  onRetry: () => void;
  onChooseAnother: () => void;
  testID?: string;
};

function RecognizingOverlay() {
  const { color, pick } = usePalette();
  const t = useT();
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
      backgroundColor={pick("rgba(0,0,0,0.4)", "$scrim")}
      alignItems="center"
      justifyContent="center"
      gap={10}
      testID="snap-recognizing"
    >
      <View flexDirection="row" alignItems="center" gap={6}>
        <IconSparkles size={18} color={color.$primaryText} />
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={14}
          color="$primaryText"
        >
          {t("fuel:snap.recognizing")}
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
                backgroundColor: color.$primary,
              },
              dotStyle,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

/** The tallest the photo is drawn; a portrait photo narrows to fit. */
const PHOTO_MAX_HEIGHT = 280;

/** A box's position on the photo, as percentages. */
function boxStyle(box: NonNullable<AiFoodItem["box"]>) {
  return {
    left: `${box.x * 100}%`,
    top: `${box.y * 100}%`,
    width: `${box.width * 100}%`,
    height: `${box.height * 100}%`,
  } as const;
}

/** A label tag's height (15 line + 2×2 padding) plus its 4px gap. */
const TAG_SPACE = 24;
/** The ✕ sits 12px in and is 36px square; tags keep clear of it. */
const CLOSE_ZONE = 52;

export type LabelPlacement = "above" | "below" | "inside";

/**
 * Where a box's name tag goes on a `frameWidth` × `frameHeight` photo. The
 * tag sits above the box (canvas N2b). Near the top edge, or where it would
 * sit under the ✕, it goes below the box, or inside the box's top edge when
 * there's no room below either.
 */
export function labelPlacement(
  box: NonNullable<AiFoodItem["box"]>,
  frameWidth: number,
  frameHeight: number,
  frameLeft = 0,
): LabelPlacement {
  // The ✕ is placed in the panel, and a narrow photo is centred in it, so
  // the box's left edge is measured in the panel too.
  const left = frameLeft + box.x * frameWidth;
  const top = box.y * frameHeight;
  const bottom = (box.y + box.height) * frameHeight;
  const underClose = (tagTop: number) =>
    left < CLOSE_ZONE && tagTop < CLOSE_ZONE;
  if (top >= TAG_SPACE && !underClose(top - TAG_SPACE)) return "above";
  if (frameHeight - bottom >= TAG_SPACE && !underClose(bottom)) return "below";
  return "inside";
}

const TAG_POSITION = {
  above: { bottom: "100%", left: -2, marginBottom: 4 },
  below: { top: "100%", left: -2, marginTop: 4 },
  inside: { top: 4, left: 4 },
} as const;

/**
 * The tag's position inside its box. An "inside" tag in a box that starts
 * under the ✕ (a whole-plate Snap) is pushed right, past the ✕.
 */
export function tagPosition(
  box: NonNullable<AiFoodItem["box"]>,
  frameWidth: number,
  frameHeight: number,
  frameLeft = 0,
) {
  const placement = labelPlacement(box, frameWidth, frameHeight, frameLeft);
  if (placement !== "inside") return TAG_POSITION[placement];
  const { top, left } = TAG_POSITION.inside;
  const boxLeft = frameLeft + box.x * frameWidth;
  const boxTop = box.y * frameHeight;
  if (boxTop + top >= CLOSE_ZONE || boxLeft + left >= CLOSE_ZONE) {
    return TAG_POSITION.inside;
  }
  return { top, left: CLOSE_ZONE - boxLeft };
}

/**
 * PER-174 (canvas N2b): the photo at the top of the sheet, drawn at its own
 * shape so the AI's boxes land on the foods, each labelled with its name in
 * a cyan tag. The ✕ closes the sheet. While the plate is read, the
 * "Recognizing…" overlay sits on the photo.
 */
function SnapPhotoPanel({
  photo,
  items,
  recognizing,
  onClose,
}: {
  photo: SnapPhotoView;
  items: readonly SnapDraftItem[];
  recognizing: boolean;
  onClose: () => void;
}) {
  const t = useT();
  const [frameWidth, setFrameWidth] = useState(0);
  const aspect =
    photo.width && photo.height ? photo.width / photo.height : 4 / 3;
  const width = Math.min(frameWidth, PHOTO_MAX_HEIGHT * aspect);
  return (
    <ColourMode mode="dark">
      <View
        onLayout={(e) => setFrameWidth(e.nativeEvent.layout.width)}
        borderRadius={16}
        overflow="hidden"
        backgroundColor="$bg"
        alignItems="center"
        minHeight={width > 0 ? undefined : PHOTO_MAX_HEIGHT}
        testID="snap-photo"
      >
        {width > 0 ? (
          <View
            width={width}
            height={width / aspect}
            position="relative"
            testID="snap-photo-frame"
          >
            <Image
              source={{ uri: photo.uri }}
              contentFit="fill"
              style={{ width: "100%", height: "100%" }}
              accessibilityLabel={t("fuel:snap.photoLabel")}
            />
            {recognizing
              ? null
              : items.map((item, i) =>
                  item.box && isFoundItem(item) ? (
                    <View
                      key={`${item.name}-${i}`}
                      position="absolute"
                      borderWidth={2}
                      borderColor="$primaryLine"
                      borderRadius={10}
                      opacity={item.on ? 1 : 0.3}
                      style={boxStyle(item.box)}
                      testID={`snap-photo-box-${i}`}
                    >
                      <View
                        position="absolute"
                        style={tagPosition(
                          item.box,
                          width,
                          width / aspect,
                          (frameWidth - width) / 2,
                        )}
                        paddingHorizontal={8}
                        paddingVertical={2}
                        borderRadius={6}
                        backgroundColor="$primary"
                        testID={`snap-photo-box-${i}-tag`}
                      >
                        <Text
                          fontFamily="$body"
                          fontWeight="600"
                          fontSize={11}
                          lineHeight={15}
                          color="$primaryInk"
                          numberOfLines={1}
                          testID={`snap-photo-box-${i}-label`}
                        >
                          {item.name}
                        </Text>
                      </View>
                    </View>
                  ) : null,
                )}
          </View>
        ) : null}
        {recognizing ? <RecognizingOverlay /> : null}
        <View position="absolute" top={12} left={12}>
          <IconBtn
            icon={<IconX size={18} />}
            tone="neutral"
            onPress={onClose}
            testID="snap-photo-close"
            accessibilityLabel={t("close")}
          />
        </View>
      </View>
    </ColourMode>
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
  const t = useT();
  if (offline) {
    return (
      <View gap={16} testID="snap-offline">
        <Text fontFamily="$body" fontSize={14} color="$text2">
          {t("fuel:snap.offline")}
        </Text>
      </View>
    );
  }

  return (
    <View gap={16} testID="snap-permission">
      <Text fontFamily="$body" fontSize={14} color="$text2">
        {t("fuel:snap.permission")}
      </Text>
      <Btn
        variant="filled"
        tone="primary"
        size="lg"
        full
        onPress={onRequestPermission}
        testID="snap-grant"
      >
        {t("fuel:snap.enableCamera")}
      </Btn>
      <Btn
        variant="outline"
        tone="primary"
        size="md"
        full
        onPress={onPickFromLibrary}
        testID="snap-pick-library-no-permission"
      >
        {t("fuel:snap.library")}
      </Btn>
    </View>
  );
}

/** The sheet's header: the gold Premium+ eyebrow, then the stage's title. */
function SnapHeader({ title }: { title: string }) {
  const t = useT();
  return (
    <View gap={6} testID="snap-header">
      <Text
        fontFamily="$body"
        fontWeight="600"
        fontSize={11}
        lineHeight={14}
        letterSpacing={2.6}
        textTransform="uppercase"
        color="$goldText"
        testID="snap-premium-eyebrow"
      >
        {t("fuel:snap.eyebrow")}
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
  return t("fuel:snap.found", { count });
}

function SearchResultRow({
  food,
  onPick,
  replacing,
}: {
  food: Food;
  onPick: (food: Food) => void;
  replacing: boolean;
}) {
  const { color } = usePalette();
  const t = useT();
  // PER-100: the food's own serving, as Quick add's search shows it.
  const serving = foodOwnServing(food);
  const kcal = scaleFoodMacros(food, serving.multiplier).kcal;
  return (
    <Pressable
      onPress={() => onPick(food)}
      testID={`snap-search-result-${food.id}`}
      accessibilityRole="button"
      accessibilityLabel={t(
        replacing ? "fuel:snap.useFood" : "fuel:snap.addFood",
        { name: food.name },
      )}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingVertical={10}
        borderBottomWidth={1}
        borderColor="$border"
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
            {`${food.brand ? `${food.brand} · ` : ""}${serving.label} · ${t("fuel:unit.kcal", { number: plainNumber(kcal) })}`}
          </Text>
        </View>
        {replacing ? (
          <IconSwap size={16} color={color.$primaryText} />
        ) : (
          <IconPlus size={16} color={color.$primaryText} />
        )}
      </View>
    </Pressable>
  );
}

/** The line under a search box: too short, searching, nothing found. */
function searchHint({
  query,
  results,
  isSearching,
}: Pick<SnapAISheetProps, "query" | "results" | "isSearching">) {
  if (query.trim().length < 2) return t("fuel:snap.typeMore");
  if (results.length > 0) return null;
  return t(isSearching ? "fuel:snap.searching" : "fuel:snap.noFoods");
}

function SearchStage(
  props: Pick<
    SnapAISheetProps,
    | "query"
    | "onQueryChange"
    | "results"
    | "isSearching"
    | "onPickFood"
    | "onCloseSearch"
  >,
) {
  const t = useT();
  const hint = searchHint(props);
  return (
    <View gap={12} testID="snap-search">
      <View flexDirection="row" alignItems="center" gap={10}>
        <IconBtn
          icon={<IconBack size={18} />}
          tone="neutral"
          onPress={props.onCloseSearch}
          testID="snap-search-back"
          accessibilityLabel={t("fuel:ai.amount.back")}
        />
        <View flex={1}>
          <SearchBar
            placeholder={t("fuel:snap.searchFoods")}
            value={props.query}
            onChangeText={props.onQueryChange}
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
          {props.results.map((food) => (
            <SearchResultRow
              key={food.id}
              food={food}
              onPick={props.onPickFood}
              replacing={false}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/** The longest food a person can type; a logged name holds 200. */
const FOOD_NAME_MAX = 100;

/**
 * Brad, 27 Dec: "What is it?" for a food the AI got wrong. The person types
 * it and "Estimate again" has the AI work out that one row, at its portion.
 * Foods matching the words show below, for an exact one instead.
 */
function FixStage(
  props: Pick<
    SnapAISheetProps,
    | "query"
    | "onQueryChange"
    | "results"
    | "isSearching"
    | "onPickFood"
    | "onCloseSearch"
    | "fixName"
    | "fixReplaced"
    | "onKeepAi"
    | "onRename"
    | "onDescribe"
    | "describing"
    | "describeError"
    | "offline"
  >,
) {
  const t = useT();
  const { color } = usePalette();
  const { query, results, describing, offline, fixName } = props;
  const problem = offline
    ? t("fuel:snap.describeOffline")
    : props.describeError;
  const typed = query.trim();
  const ready = typed.length >= 2;
  const canEstimate = ready && !describing && !offline;
  // With no AI and no food to pick, the name can still be put right.
  const canRename =
    ready &&
    problem !== null &&
    !props.isSearching &&
    results.length === 0 &&
    typed !== fixName;
  return (
    <View gap={12} testID="snap-fix">
      <View flexDirection="row" alignItems="center" gap={10}>
        <IconBtn
          icon={<IconBack size={18} />}
          tone="neutral"
          onPress={props.onCloseSearch}
          testID="snap-search-back"
          accessibilityLabel={t("fuel:ai.amount.back")}
        />
        <Text
          flex={1}
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="snap-fix-thought"
        >
          {t("fuel:snap.aiThought", { name: fixName })}
        </Text>
      </View>
      <View
        height={48}
        justifyContent="center"
        paddingHorizontal={14}
        borderRadius={12}
        backgroundColor="$surface2"
        borderColor="$border2"
        borderWidth={1}
      >
        <TextInput
          value={query}
          onChangeText={props.onQueryChange}
          onSubmitEditing={canEstimate ? props.onDescribe : undefined}
          placeholder={t("fuel:snap.describePlaceholder")}
          placeholderTextColor={color.$text3}
          accessibilityLabel={t("fuel:snap.titleFix")}
          autoFocus
          editable={!describing}
          maxLength={FOOD_NAME_MAX}
          returnKeyType="done"
          style={{
            fontFamily: "Geist",
            fontSize: 16,
            color: color.$text,
            padding: 0,
          }}
          testID="snap-fix-input"
        />
      </View>
      {problem ? (
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$warningText"
          accessibilityLiveRegion="polite"
          testID="snap-fix-error"
        >
          {problem}
        </Text>
      ) : null}
      <Btn
        variant="filled"
        tone="primary"
        size="lg"
        full
        icon={<IconSparkles size={16} />}
        disabled={!canEstimate}
        onPress={props.onDescribe}
        testID="snap-fix-estimate"
      >
        {describing
          ? t("fuel:quickAdd.estimating")
          : t("fuel:snap.estimateAgain")}
      </Btn>
      {ready && !describing && !offline ? (
        <View gap={4} testID="snap-fix-foods">
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {results.length > 0 ? t("fuel:snap.orPickFood") : searchHint(props)}
          </Text>
          {results.map((food) => (
            <SearchResultRow
              key={food.id}
              food={food}
              onPick={props.onPickFood}
              replacing
            />
          ))}
        </View>
      ) : null}
      <View gap={10} testID="snap-fix-actions">
        {canRename ? (
          <Btn
            variant="outline"
            tone="primary"
            size="md"
            full
            icon={<IconEdit size={16} />}
            onPress={() => props.onRename(typed)}
            testID="snap-fix-rename"
          >
            {t("fuel:snap.rename", { name: typed })}
          </Btn>
        ) : null}
        <Btn
          variant="ghost"
          tone="primary"
          size="md"
          full
          onPress={props.onKeepAi}
          testID="snap-fix-keep"
        >
          {props.fixReplaced
            ? t("fuel:snap.backToEstimate")
            : t("fuel:snap.keepEstimate")}
        </Btn>
      </View>
    </View>
  );
}

/**
 * True when the amount editor's Done button clears the keyboard without the
 * sheet lifting. The 86% sheet starts 14% down the screen; Done's bottom edge
 * is ~434pt below that at default text size, and grows with the user's Text
 * Size (`fontScale`). A number pad with its bar is up to ~300pt, and Done
 * keeps a 16pt margin above it. Anything tighter keeps the lift, so Done is
 * never under the keyboard: iPhone SE, mini and 15/16 lift; 16 Pro, Plus and
 * Pro Max at default text stay put.
 */
const SHEET_TOP = 0.14;
const EDITOR_BOTTOM_PT = 434;
const NUMBER_PAD_PT = 300;
const DONE_MARGIN_PT = 16;

export function amountEditorClearsKeyboard(
  windowHeight: number,
  fontScale = 1,
): boolean {
  const doneBottom =
    windowHeight * SHEET_TOP + EDITOR_BOTTOM_PT * Math.max(1, fontScale);
  return doneBottom + DONE_MARGIN_PT <= windowHeight - NUMBER_PAD_PT;
}

export function SnapAISheetPresenter(props: SnapAISheetProps) {
  const t = useT();
  const { height: windowHeight, fontScale } = useWindowDimensions();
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
    meals,
    mealKey,
    onMealChange,
    photo,
    onConfirm,
    confirming,
    errorMessage,
    onRetry,
    onChooseAnother,
    onAddMissing,
    testID = "snap-sheet",
  } = props;
  const reviewing = stage === "confirm" || stage === "added";
  // What the AI found, ticked or not; the Log button counts what's ticked.
  const foundCount = items.filter(isFoundItem).length;
  const showPhoto = photo !== null && (reviewing || stage === "recognizing");

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={86}
      // On a tall screen the amount editor sits clear of the keyboard: the
      // sheet stays put rather than jumping up (Brad, 15 Dec). A short screen
      // still lifts, so Done is never hidden.
      liftForKeyboard={
        stage !== "amount" ||
        !amountEditorClearsKeyboard(windowHeight, fontScale)
      }
      testID={testID}
    >
      {showPhoto ? (
        <>
          <SnapPhotoPanel
            photo={photo}
            items={items}
            recognizing={stage === "recognizing"}
            onClose={onClose}
          />
          <View height={18} />
        </>
      ) : null}
      <SnapHeader
        title={
          reviewing
            ? foundTitle(foundCount)
            : stage === "search"
              ? t("fuel:snap.titleSearch")
              : stage === "fix"
                ? t("fuel:snap.titleFix")
                : stage === "amount"
                  ? t("fuel:snap.titleAmount")
                  : stage === "recognizing"
                    ? t("fuel:snap.titleRecognizing")
                    : t("fuel:snap.titleDefault")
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
        showPhoto ? null : (
          <ColourMode mode="dark">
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
          </ColourMode>
        )
      ) : stage === "search" ? (
        <SearchStage
          query={props.query}
          onQueryChange={props.onQueryChange}
          results={props.results}
          isSearching={props.isSearching}
          onPickFood={props.onPickFood}
          onCloseSearch={props.onCloseSearch}
        />
      ) : stage === "fix" ? (
        <FixStage {...props} />
      ) : stage === "amount" && props.amountEditor ? (
        <AiAmountEditorPresenter {...props.amountEditor} testID="snap-amount" />
      ) : reviewing ? (
        <AiDraftConfirmPresenter
          items={items}
          onEditGrams={onEditGrams}
          totalKcal={totalKcal}
          meals={meals}
          mealKey={mealKey}
          onMealChange={onMealChange}
          onConfirm={onConfirm}
          added={stage === "added"}
          confirming={confirming}
          onAddMissing={onAddMissing}
          onToggle={props.onToggle}
          onOpenAmount={props.onOpenAmount}
          onFixFood={props.onFixFood}
          note={t("fuel:snap.note")}
          testID="snap-confirm"
        />
      ) : (
        <View gap={16} testID="snap-error">
          <Text fontFamily="$body" fontSize={14} color="$text2">
            {errorMessage ?? t("fuel:snap.readFailed")}
          </Text>
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={onRetry}
            testID="snap-error-retry"
          >
            {t("retry")}
          </Btn>
          <Btn
            variant="outline"
            tone="primary"
            size="md"
            full
            onPress={onChooseAnother}
            testID="snap-error-choose-another"
          >
            {t("fuel:snap.chooseAnother")}
          </Btn>
        </View>
      )}
    </BottomSheet>
  );
}
