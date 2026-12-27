/**
 * <MealprintPreferencesPresenter> — the Mealprint food-preferences surface
 * (spec-26 STORY-001, T-0.6). ONE presenter serves both entry points:
 *
 *  - **wizard** — first run from the Fuel Mealprint card. Skippable (AC 1.4);
 *    the skip means {@link DEFAULT_MEALPRINT_PREFERENCES}.
 *  - **editor** — the "Food preferences" row on Fuel Targets. Same controls, a
 *    Cancel instead of a Skip, and no intro.
 *
 * Pure: every value and handler is a prop.
 *
 * ## ⚠ The two safety surfaces here are not decoration
 *
 * 1. **Allergen chips are visually distinct from dislikes (AC 1.2)**, and the
 *    distinction is load-bearing rather than stylistic. The two lists are filtered
 *    by completely different mechanisms with completely different guarantees: an
 *    allergen chip is matched on Open Food Facts `allergens_tags` and **fails
 *    closed** (a row whose tags cannot be interpreted is excluded, never cleared),
 *    while a dislike is matched on a normalised NAME TOKEN and carries no safety
 *    claim at all. A user who types "peanuts" into the dislike box and believes
 *    they have declared an allergy has been misled by the UI. Hence the amber
 *    treatment, the warning glyph, the separate section, and copy on the dislike
 *    field pointing at the allergen chips.
 *
 * 2. **{@link LABEL_CHECK_COPY} + {@link MEDICAL_SCOPE_COPY} render together, in
 *    ONE always-visible panel, regardless of allergen selection** (amendment
 *    2026-08 § C). AC 1.2 reads as "adding a chip shows it"; this screen
 *    deliberately diverges, because AC 1.2's authoring predates the design
 *    source review — `gtm-d8-anymeal-parts.jsx:220-228`'s `AMDisclaimer` is
 *    persistent, and prototype fidelity wins per this repo's port discipline. A
 *    user who sets a dietary pattern or a dislike but never touches an
 *    allergen chip must still see "always check labels" — the copy is a legal
 *    surface either way, do not paraphrase, shorten, or split it. See
 *    `domain/models/mealprint.ts` for why the equivalent disclaimer on the
 *    suggest/plan/draft surfaces stays gated on `labelCheckRequired` — THAT
 *    gating is untouched; this divergence is local to this screen only.
 *
 * ## ⚠ Halal / kosher say what is ENFORCED, never that it is certified
 *
 * Certification appears nowhere in the food data. {@link partialEnforcementCopy}
 * names the determinable subset (pork; plus alcohol for halal, shellfish for
 * kosher) and nothing more — locked decision 10. Implying certification would be
 * a compliance claim with no basis, on a feature whose stated scope is lifestyle
 * rather than prescription.
 *
 * Spec: specs/26-mealprint-meal-planning/requirements.md STORY-001
 *       specs/26-mealprint-meal-planning/design.md § 4
 */

import { HeaderTextButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { Pressable } from "react-native";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import { Btn } from "@/ui/components/foundation";
import { EffortRadio } from "./MealprintHomePresenter";
import { IconAlert, IconCheck, IconX } from "@/ui/components/icons";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import {
  ALLERGEN_LABELS,
  AVOID_ALLERGENS,
  DIETARY_PATTERNS,
  DIETARY_PATTERN_LABELS,
  EFFORT_LEVELS,
  MAX_FREE_TEXT_ITEMS,
  MAX_FREE_TEXT_LENGTH,
  partialEnforcementCopy,
  type AllergenKey,
  type DietaryPattern,
  type EffortLevel,
} from "@/domain/models/mealprint";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

export type MealprintPreferencesMode = "wizard" | "editor";

export type MealprintPreferencesProps = {
  readonly mode: MealprintPreferencesMode;
  /** True on the very first paint while the cached row is still absent. */
  readonly isLoadingInitial: boolean;
  readonly isSaving: boolean;
  /**
   * Container-supplied failure text for a state the user can act on.
   *
   * ⚠ Today the only two values are "you're not signed in" and "we couldn't load
   * your preferences, so there's nothing to save yet" — NOT a server validation
   * message. The save is queued, so a rejected PUT surfaces on the sync-failure
   * screen rather than here; see `ApiPort.setMealprintPreferences` for the full
   * note. Do not add a generic "something went wrong" to this: every value here
   * should tell the user what to do next.
   */
  readonly errorMessage: string | null;
  /**
   * ⚠ TRUE when the preferences could not be read AND this device has nothing
   * cached — so the form would render empty defaults over a server row we never
   * saw.
   *
   * The whole form is replaced by a retry panel in that state, and this is a
   * SAFETY guard rather than a nicety: `PUT /nutrition/preferences` is a full
   * last-write-wins replacement, so an unseeded Save (or the wizard's Skip, which
   * is a real write) would delete the user's saved allergen list. `commit()` also
   * refuses independently — this is the half that stops the user reaching the
   * button at all.
   */
  readonly loadFailed: boolean;
  /** Re-read the preferences. Only wired in the `loadFailed` state. */
  readonly onRetryLoad: () => void;

  readonly dietaryPatterns: readonly DietaryPattern[];
  readonly onTogglePattern: (pattern: DietaryPattern) => void;

  readonly avoidAllergens: readonly AllergenKey[];
  readonly onToggleAllergen: (allergen: AllergenKey) => void;

  readonly avoidFoods: readonly string[];
  readonly avoidFoodDraft: string;
  readonly onAvoidFoodDraftChange: (text: string) => void;
  readonly onAddAvoidFood: () => void;
  readonly onRemoveAvoidFood: (value: string) => void;

  readonly likedFoods: readonly string[];
  readonly likedFoodDraft: string;
  readonly onLikedFoodDraftChange: (text: string) => void;
  readonly onAddLikedFood: () => void;
  readonly onRemoveLikedFood: (value: string) => void;

  /**
   * Kept so the container can save it unchanged. PER-134 (canvas N25): the
   * screen shows Your meals instead of a meals-a-day stepper, because a
   * Mealprint day now uses Your meals; meals a day is only the fallback when
   * someone has fewer than two meals.
   */
  readonly mealsPerDay: number;
  readonly onMealsPerDayChange: (value: number) => void;
  /** PER-134: "Breakfast, Lunch, Dinner, Snacks" (Your meals). */
  readonly mealsText: string;
  readonly mealCount: number;
  /** Opens the Your meals sheet. */
  readonly onEditMeals: () => void;

  readonly effortLevel: EffortLevel;
  readonly onEffortLevelChange: (value: EffortLevel) => void;

  readonly onSave: () => void;
  /** Leave without saving or changing the user's existing preferences. */
  readonly onCancel: () => void;
  /** Wizard first run: explicitly skip setup (records the default choice). */
  readonly onDismiss: () => void;
  /**
   * Text for the dismiss action.
   *
   * ⚠ Container-supplied rather than derived from {@link mode}, because it has to
   * follow what dismiss actually DOES. The wizard writes the defaults only on a
   * genuine first run; when the user already has saved choices it just leaves, and
   * labelling that "Skip" would promise to discard answers it in fact keeps. See
   * `MealprintPreferencesContainer`'s `hasSavedChoices`.
   *
   * ⚠ REQUIRED. It was optional with a `mode`-derived fallback, which is exactly the
   * label the container proved wrong — silently available to the next caller.
   */
  readonly dismissLabel: string;
  readonly testID?: string;
};

export function MealprintPreferencesPresenter({
  mode,
  isLoadingInitial,
  isSaving,
  errorMessage,
  loadFailed,
  onRetryLoad,
  dietaryPatterns,
  onTogglePattern,
  avoidAllergens,
  onToggleAllergen,
  avoidFoods,
  avoidFoodDraft,
  onAvoidFoodDraftChange,
  onAddAvoidFood,
  onRemoveAvoidFood,
  likedFoods,
  likedFoodDraft,
  onLikedFoodDraftChange,
  onAddLikedFood,
  onRemoveLikedFood,
  mealsText,
  mealCount,
  onEditMeals,
  effortLevel,
  onEffortLevelChange,
  onSave,
  onCancel,
  onDismiss,
  dismissLabel,
  testID = "mealprint-preferences-screen",
}: MealprintPreferencesProps) {
  const { color, pick, wash } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  const isWizard = mode === "wizard";
  const dismissText = dismissLabel;
  const partialCaveat = partialEnforcementCopy(dietaryPatterns);

  if (isLoadingInitial) {
    return (
      <ScreenShell
        template="pushed"
        title={
          isWizard
            ? t("fuel:mealprintEntry.setUp")
            : t("fuel:mealprintHome.foodPreferences")
        }
        onBack={onCancel}
        backLabel={t("fuel:mealprintPrefs.goBack")}
        backTestID="mealprint-preferences-dismiss"
        testID={testID}
      >
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }

  // ⚠ Before the form, not alongside it. See `loadFailed` — an editable form here
  // is a delete button for the user's allergen list.
  if (loadFailed) {
    return (
      <ScreenShell
        template="pushed"
        title={
          isWizard
            ? t("fuel:mealprintEntry.setUp")
            : t("fuel:mealprintHome.foodPreferences")
        }
        onBack={onCancel}
        backLabel={t("fuel:mealprintPrefs.goBack")}
        backTestID="mealprint-preferences-dismiss"
        testID={testID}
      >
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          paddingHorizontal={24}
          gap={12}
          testID="mealprint-preferences-load-failed"
        >
          <IconAlert size={22} color={color.$goldText} />
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={16}
            color="$text"
            textAlign="center"
          >
            {t("fuel:safety.loadFailedTitle")}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={19}
            color="$text3"
            textAlign="center"
          >
            {t("fuel:safety.loadFailedBody")}
          </Text>
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={onRetryLoad}
            testID="mealprint-preferences-retry-load"
          >
            {t("tryAgain")}
          </Btn>
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={
        isWizard
          ? t("fuel:mealprintEntry.setUp")
          : t("fuel:mealprintHome.foodPreferences")
      }
      onBack={onCancel}
      backLabel={
        isWizard
          ? t("fuel:mealprintPrefs.cancelSetup")
          : t("fuel:mealprintPrefs.cancelEditing")
      }
      backDisabled={isSaving}
      backTestID="mealprint-preferences-dismiss"
      action={
        <HeaderTextButton
          label={
            isSaving
              ? t("fuel:mealprintPrefs.saving")
              : t("fuel:mealprintPrefs.save")
          }
          accessibilityLabel={t("fuel:mealprintPrefs.saveSpoken")}
          onPress={onSave}
          disabled={isSaving}
          testID="mealprint-preferences-save"
        />
      }
      testID={testID}
    >
      {/* ⚠ The KeyboardAvoidingView must WRAP both the scroll view and the
          pinned footer, and the footer must be INSIDE it.
          `CreateExercisePresenter` documents the same requirement verbatim: iOS
          does not resize the window, so a footer that is a SIBLING of the KAV
          stays put and the keyboard covers it. This screen has two
          always-visible text inputs (dislikes + likes), so on the first-run
          wizard the sequence "tap Add a food you dislike → press Save and
          continue" would otherwise be impossible — the commit button occluded on
          the screen whose whole purpose is to commit. Before the CTA was pinned
          it was the last scroll row, which the keyboard could be scrolled past;
          pinning it is what created the need for this. */}
      <KeyboardAvoider style={{ flex: 1 }}>
        <KeyboardAwareScroll
          bottomOffset={isWizard ? clearFooter(76 + insets.bottom) : undefined}
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 14,
            // The wizard's pinned footer takes over the bottom inset; paying it
            // twice would leave a dead band of scroll above the CTA.
            paddingBottom: isWizard ? 28 : 40 + insets.bottom,
            gap: 20,
          }}
          showsVerticalScrollIndicator={false}
          // ⚠ Required, not cosmetic. This screen has two always-visible text
          // fields, and without it RN's responder capture eats the FIRST tap on
          // every chip, stepper and segment while a field is focused — the exact
          // failure `Segmented`'s own ScrollView documents.
          keyboardShouldPersistTaps="handled"
        >
          {errorMessage ? (
            <View
              paddingHorizontal={14}
              paddingVertical={10}
              borderRadius={12}
              backgroundColor={pick(color.$errorDim, wash("error", 0.08))}
              borderWidth={1}
              borderColor="$errorLine"
              testID="mealprint-preferences-error"
            >
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$errorText"
                textAlign="center"
              >
                {errorMessage}
              </Text>
            </View>
          ) : null}

          {isWizard ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              lineHeight={19}
              color="$text2"
              testID="mealprint-preferences-intro"
            >
              {/* ⚠ Follows the dismiss action. Offering to "skip it entirely"
                  while the button says Cancel promises to discard answers that
                  are in fact kept — see `dismissLabel`. */}
              {dismissText === "Skip"
                ? t("fuel:mealprintPrefs.introSkip")
                : t("fuel:mealprintPrefs.introSaved")}
            </Text>
          ) : null}

          {/* ── Dietary pattern ─────────────────────────────────────────── */}
          <Section
            title={t("fuel:mealprintPrefs.howYouEat")}
            sub={t("fuel:mealprintPrefs.pickAny")}
            testID="mealprint-preferences-patterns"
          >
            <View flexDirection="row" flexWrap="wrap" gap={8}>
              {DIETARY_PATTERNS.map((pattern) => (
                <ToggleChip
                  key={pattern}
                  label={DIETARY_PATTERN_LABELS[pattern]}
                  selected={dietaryPatterns.includes(pattern)}
                  onPress={() => onTogglePattern(pattern)}
                  testID={`mealprint-pattern-${pattern}`}
                />
              ))}
            </View>
            {partialCaveat ? (
              <Caveat
                text={partialCaveat}
                testID="mealprint-partial-enforcement"
              />
            ) : null}
          </Section>

          {/* ── Allergens ───────────────────────────────────────────────── */}
          <Section
            title={t("fuel:safety.allergensTitle")}
            sub={t("fuel:safety.allergensSub")}
            safety
            testID="mealprint-preferences-allergens"
          >
            <View flexDirection="row" flexWrap="wrap" gap={8}>
              {AVOID_ALLERGENS.map((allergen) => (
                <AllergenChip
                  key={allergen}
                  label={ALLERGEN_LABELS[allergen]}
                  selected={avoidAllergens.includes(allergen)}
                  onPress={() => onToggleAllergen(allergen)}
                  testID={`mealprint-allergen-${allergen}`}
                />
              ))}
            </View>
          </Section>

          {/* AC 1.5 / locked decision 10 + amendment 2026-08 § C. Rendered
            unconditionally in BOTH modes, right under the allergens (canvas
            N24). See the file docstring for why this diverges from AC 1.2's
            literal "adding a chip shows it" wording. */}
          <PersistentDisclaimer />

          {/* ── Dislikes ────────────────────────────────────────────────── */}
          <FreeTextSection
            title={t("fuel:mealprintPrefs.dislikesTitle")}
            sub={t("fuel:mealprintPrefs.dislikesSub")}
            placeholder={t("fuel:mealprintPrefs.dislikesPlaceholder")}
            values={avoidFoods}
            draft={avoidFoodDraft}
            onDraftChange={onAvoidFoodDraftChange}
            onAdd={onAddAvoidFood}
            onRemove={onRemoveAvoidFood}
            idPrefix="mealprint-dislike"
            /* ⚠ The one place the UI states the guarantee gap outright. Without it
             a user types "peanuts" here and reasonably believes they have
             declared an allergy — this list is name-matched only. */
            footnote={t("fuel:safety.nameMatchOnly")}
          />

          {/* ── Likes ───────────────────────────────────────────────────── */}
          <FreeTextSection
            title={t("fuel:mealprintPrefs.likesTitle")}
            sub={t("fuel:mealprintPrefs.likesSub")}
            placeholder={t("fuel:mealprintPrefs.likesPlaceholder")}
            values={likedFoods}
            draft={likedFoodDraft}
            onDraftChange={onLikedFoodDraftChange}
            onAdd={onAddLikedFood}
            onRemove={onRemoveLikedFood}
            idPrefix="mealprint-like"
          />

          {/* ── Meals (PER-134, canvas N25): Your meals ─────────────────── */}
          <Section
            title={t("fuel:mealprintPrefs.meals")}
            testID="mealprint-preferences-meals"
          >
            <Pressable
              onPress={onEditMeals}
              accessibilityRole="button"
              accessibilityLabel={t("fuel:mealprintPrefs.usesMealsSpoken", {
                count: mealCount,
                meals: mealsText,
              })}
              testID="mealprint-meals-edit"
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={12}
                paddingBottom={10}
                borderBottomWidth={1}
                borderColor="$border"
              >
                <View flex={1} gap={2}>
                  <Text
                    fontFamily="$body"
                    fontSize={15}
                    fontWeight="500"
                    color="$text"
                  >
                    {t("fuel:mealprintPrefs.usesMeals", {
                      count: mealCount,
                    })}
                  </Text>
                  <Text fontFamily="$body" fontSize={12} color="$text3">
                    {mealsText}
                  </Text>
                </View>
                <Text
                  fontFamily="$body"
                  fontSize={13}
                  fontWeight="600"
                  color="$primaryText"
                >
                  {t("fuel:mealprintHome.edit")}
                </Text>
              </View>
            </Pressable>
          </Section>

          {/* ── Effort ──────────────────────────────────────────────────── */}
          <Section
            title={t("fuel:mealprintHome.cooking")}
            testID="mealprint-preferences-effort"
          >
            {/* PER-134 (canvas N25): a radio list with each level's line. */}
            <View
              accessibilityRole="radiogroup"
              accessibilityLabel={t("fuel:mealprintHome.cooking")}
              testID="mealprint-effort"
            >
              {EFFORT_LEVELS.map((level) => (
                <EffortRadio
                  key={level}
                  level={level}
                  selected={effortLevel === level}
                  onPress={() => onEffortLevelChange(level)}
                  testID={`mealprint-effort-option-${level}`}
                />
              ))}
            </View>
          </Section>
        </KeyboardAwareScroll>

        {/* ⚠ PINNED, not the last row of the scroll. This form is seven sections
            long and grows further with each conditional caveat, so a CTA at the
            end of the stack is reachable only by scrolling past everything — on
            the FIRST-RUN screen, where the user has no idea how long the form is.
            The header Save covers the editor; the wizard gets the explicit
            commit. Ports the prototype's `AMSticky` (design-source
            `screens.jsx:23`). Inside the KAV — see the note above it. */}
        {isWizard ? (
          <View
            paddingHorizontal={16}
            paddingTop={12}
            paddingBottom={12 + insets.bottom}
            borderTopWidth={1}
            borderColor="$border"
            backgroundColor="$surface"
          >
            <View gap={10}>
              <Btn
                variant="filled"
                tone="primary"
                size="lg"
                full
                icon={<IconCheck size={16} />}
                onPress={onSave}
                disabled={isSaving}
                testID="mealprint-preferences-wizard-cta"
              >
                {isSaving
                  ? t("fuel:mealprintPrefs.saving")
                  : t("fuel:mealprintPrefs.saveContinue")}
              </Btn>
              {dismissText === "Skip" ? (
                <Btn
                  variant="ghost"
                  tone="primary"
                  size="md"
                  full
                  onPress={onDismiss}
                  disabled={isSaving}
                  testID="mealprint-preferences-skip"
                >
                  {t("fuel:mealprintPrefs.skipForNow")}
                </Btn>
              ) : null}
            </View>
          </View>
        ) : null}
      </KeyboardAvoider>
    </ScreenShell>
  );
}

// ── Building blocks ─────────────────────────────────────────────────────────

/**
 * A titled block.
 *
 * `safety` marks the section as part of the amber channel — an alert glyph beside
 * the heading and an amber sub-line. Used by the allergen section ONLY, so that
 * AC 1.2's "visually distinct" holds at section level and not just at chip level:
 * a user scanning the form sees the amber band before they read a single chip.
 */
function Section({
  title,
  sub,
  safety = false,
  children,
  testID,
}: {
  title: string;
  sub?: string;
  safety?: boolean;
  children: React.ReactNode;
  testID?: string;
}) {
  const { color } = usePalette();
  return (
    <View gap={10} testID={testID}>
      <View
        flexDirection="row"
        alignItems="center"
        gap={7}
        // ⚠ Both halves fix a real clip found on an iPhone 17 Pro: with the row
        // unwrapped and the sub unshrinkable, "Foods you'd rather not eat" +
        // "Mushrooms, olives, anything you just don't like" ran off the right
        // edge, losing the last three words. `flexWrap` lets a long sub drop to
        // its own line; `flexShrink` on the sub lets it wrap rather than push.
        flexWrap="wrap"
      >
        {safety ? <IconAlert size={15} color={color.$goldText} /> : null}
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={16}
          color="$text"
        >
          {title}
        </Text>
        {sub ? (
          <Text
            fontFamily="$body"
            fontSize={11.5}
            color={safety ? "$goldText" : "$text3"}
            flexShrink={1}
          >
            {sub}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/**
 * A neutral, primary-accented multi-select chip — dietary patterns.
 *
 * ⚠ Deliberately a DIFFERENT shape and colour from {@link AllergenChip}. See the
 * presenter docstring: the two lists have different enforcement guarantees, and
 * making them look alike is how a user comes to believe a dislike is an allergy
 * declaration.
 */
function ToggleChip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { color } = usePalette();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={6}
        height={38}
        paddingHorizontal={13}
        borderRadius={19}
        backgroundColor={selected ? "$primaryDim" : "$cardRaised"}
        borderWidth={1}
        borderColor={selected ? "$primaryLine" : "$border2"}
      >
        {selected ? <IconCheck size={14} color={color.$primaryText} /> : null}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          color={selected ? "$primaryText" : "$text2"}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/**
 * An allergen chip: amber, square-shouldered, and carrying a warning glyph when
 * active (AC 1.2's "visually distinct").
 *
 * ⚠ Amber rather than the error red on purpose. Red reads as "something is
 * wrong"; selecting an allergen is a correct and expected action, and the amber
 * says "this one is a safety constraint, treated differently" without implying a
 * fault.
 */
function AllergenChip({
  label,
  selected,
  onPress,
  testID,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={
        selected
          ? t("fuel:safety.avoiding", { label })
          : t("fuel:safety.notAvoiding", { label })
      }
    >
      <View
        flexDirection="row"
        alignItems="center"
        gap={6}
        height={38}
        paddingHorizontal={12}
        // Square-shouldered (8) against the patterns' pill (19) — the shape
        // difference survives greyscale and colour-blindness, which a hue
        // difference alone does not.
        borderRadius={8}
        backgroundColor={selected ? "$goldDim" : "$cardRaised"}
        borderWidth={1}
        borderColor={selected ? "$goldLine" : "$border2"}
      >
        {selected ? <IconAlert size={14} color={color.$goldText} /> : null}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          color={selected ? "$goldText" : "$text2"}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

/** An amber note — the label-check disclaimer and the halal/kosher caveat. */
function Caveat({ text, testID }: { text: string; testID: string }) {
  const { color } = usePalette();
  return (
    <View
      flexDirection="row"
      gap={8}
      paddingHorizontal={12}
      paddingVertical={10}
      borderRadius={10}
      backgroundColor="$goldDim"
      borderWidth={1}
      borderColor="$border2"
      testID={testID}
    >
      <View paddingTop={1}>
        <IconAlert size={14} color={color.$goldText} />
      </View>
      <Text
        fontFamily="$body"
        fontSize={12}
        lineHeight={17.5}
        color="$text2"
        flex={1}
      >
        {text}
      </Text>
    </View>
  );
}

/**
 * The persistent safety disclaimer (amendment 2026-08 § C) — carries BOTH
 * {@link LABEL_CHECK_COPY} and {@link MEDICAL_SCOPE_COPY}, ALWAYS visible on
 * this screen regardless of allergen selection. Mirrors the design source's
 * always-on `AMDisclaimer` (`gtm-d8-anymeal-parts.jsx:220-228`) — see the file
 * docstring for why this diverges from AC 1.2's "adding a chip shows it"
 * wording, and why that gating is untouched everywhere else (suggest/plan/
 * draft still key off `labelCheckRequired`).
 *
 * ⚠ Both lines stay the reviewed catalogue messages verbatim — this only changes WHEN
 * they render, never what they say.
 */
function PersistentDisclaimer() {
  const { color, pick } = usePalette();
  const t = useT();
  return (
    <View
      flexDirection="row"
      gap={10}
      paddingHorizontal={14}
      paddingVertical={12}
      borderRadius={12}
      backgroundColor="$goldDim"
      borderWidth={1}
      borderColor="$border2"
      testID="mealprint-label-check-disclaimer"
    >
      <View paddingTop={1}>
        <IconAlert size={15} color={color.$goldText} />
      </View>
      <View flex={1} gap={4}>
        <Text fontFamily="$body" fontSize={12} lineHeight={17.5} color="$text2">
          {t("fuel:safety.labelCheck")}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={11.5}
          lineHeight={17}
          color={pick(color.$text4, color.$text3)}
          testID="mealprint-medical-scope"
        >
          {t("fuel:safety.medicalScope")}
        </Text>
      </View>
    </View>
  );
}

/**
 * A free-text list: an input that adds on submit, plus removable chips.
 *
 * The cap is enforced HERE as well as server-side, and the count is shown once
 * the list is close to full — mirroring `MAX_FREE_TEXT_ITEMS` /
 * `MAX_FREE_TEXT_LENGTH` so a rejected save is unreachable from this screen
 * rather than merely unlikely. (Every entry lands in the model prompt, which is
 * why the backend bounds it at all.)
 */
function FreeTextSection({
  title,
  sub,
  placeholder,
  values,
  draft,
  onDraftChange,
  onAdd,
  onRemove,
  idPrefix,
  footnote,
}: {
  title: string;
  sub: string;
  placeholder: string;
  values: readonly string[];
  draft: string;
  onDraftChange: (text: string) => void;
  onAdd: () => void;
  onRemove: (value: string) => void;
  idPrefix: string;
  footnote?: string;
}) {
  const { color, pick } = usePalette();
  const t = useT();
  const full = values.length >= MAX_FREE_TEXT_ITEMS;
  const canAdd = !full && draft.trim().length > 0;
  return (
    <Section title={title} sub={sub} testID={`${idPrefix}-section`}>
      <View flexDirection="row" gap={8} alignItems="center">
        <View
          flex={1}
          height={44}
          paddingHorizontal={12}
          borderRadius={12}
          backgroundColor={pick(color.$surface3, color.$surface2)}
          borderWidth={1}
          borderColor="$border2"
          justifyContent="center"
        >
          <TextInput
            value={draft}
            onChangeText={onDraftChange}
            onSubmitEditing={() => {
              if (canAdd) onAdd();
            }}
            editable={!full}
            placeholder={full ? t("fuel:mealprintPrefs.maximum") : placeholder}
            placeholderTextColor={color.$text3}
            maxLength={MAX_FREE_TEXT_LENGTH}
            returnKeyType="done"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel={title}
            testID={`${idPrefix}-input`}
            style={{
              color: color.$text,
              fontFamily: "Geist",
              fontSize: 14,
              padding: 0,
            }}
          />
        </View>
        <Btn
          variant="outline"
          tone="primary"
          size="md"
          onPress={onAdd}
          disabled={!canAdd}
          testID={`${idPrefix}-add`}
        >
          {t("fuel:mealprintPrefs.add")}
        </Btn>
      </View>

      {values.length > 0 ? (
        <View flexDirection="row" flexWrap="wrap" gap={8}>
          {values.map((value) => (
            <Pressable
              key={value}
              onPress={() => onRemove(value)}
              testID={`${idPrefix}-chip-${value}`}
              accessibilityRole="button"
              accessibilityLabel={t("fuel:mealprintPrefs.removeValue", {
                value,
              })}
            >
              <View
                flexDirection="row"
                alignItems="center"
                gap={6}
                height={34}
                paddingLeft={12}
                paddingRight={9}
                borderRadius={17}
                backgroundColor={pick(color.$surface3, color.$surface2)}
                borderWidth={1}
                borderColor="$border2"
              >
                <Text fontFamily="$body" fontSize={13} color="$text2">
                  {value}
                </Text>
                <IconX size={13} color={color.$text3} />
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {footnote ? (
        <Text
          fontFamily="$body"
          fontSize={11.5}
          lineHeight={17}
          color="$text3"
          testID={`${idPrefix}-footnote`}
        >
          {footnote}
        </Text>
      ) : null}
    </Section>
  );
}
