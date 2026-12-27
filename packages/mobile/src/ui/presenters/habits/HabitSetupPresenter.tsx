import { ScreenShell } from "@/ui/components/ScreenShell";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";

import { Btn, HeaderBar, IconBtn } from "@/ui/components/foundation";
import { IconBack, IconInfo } from "@/ui/components/icons";
import {
  HABIT_ORDER,
  type HabitCategory,
  type HabitConfig,
} from "@/domain/models/habit-config";
import type { VolumeUnit } from "@/shared/utils";
import { HabitCardPresenter } from "./HabitCardPresenter";
import { StreakSectionPresenter } from "./StreakSectionPresenter";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <HabitSetupPresenter> — the one-page habit setup screen (18-habit-setup,
 * Phase 18.7 — T-18.7.7). Pure port of the prototype `HabitSetupScreen`
 * (~/Downloads/habit_design/habit-setup.jsx + README § Layout): header (back +
 * "HABIT SETUP" eyebrow + "Your habits" + intro), the collection
 * `StreakSection`, five `HabitCard`s in order (water, gym, steps, sleep,
 * calories), and a footer note pointing to Home for holidays, plus a sticky
 * Save footer. Pure — the container owns all data + callbacks.
 *
 * Save model: toggles/targets/freq/leniency update the container's local draft
 * instantly (no server write); the sticky Save button commits the batch. It's
 * pinned outside the ScrollView so it stays visible while the cards scroll, and
 * is disabled until the draft is dirty (and while a save is in flight).
 */

export type HabitSetupPresenterProps = {
  /** Keyed by category; the presenter renders them in HABIT_ORDER. */
  configs: Record<HabitCategory, HabitConfig>;
  streak: number;
  longest: number;
  freezeTokens: number;
  atRisk: boolean;
  skipped: boolean;
  /** Coach view → the Save button reads the trainer accent. */
  isCoach?: boolean;
  /** Journey mode keeps the real editor/save path but adopts onboarding chrome. */
  onboarding?: boolean;
  /** Which onboarding step this is, when it isn't the usual one. */
  step?: string;
  /** Display unit for the WATER category's target (device-QA #5/#7) — "l"
   *  (default) is unchanged; "cups" (imperial) displays/steps it in cups.
   *  Forwarded to every `<HabitCardPresenter>`; every other category
   *  ignores it. */
  volumeUnit?: VolumeUnit;
  /** Draft diverges from the last-saved baseline and no save is in flight. */
  canSave: boolean;
  /** A save is committing → Save shows "Saving…" and is disabled. */
  saving: boolean;
  /** A save just completed successfully → briefly show "Saved" next to the
   *  Save button (QA-6: coach Save had no success feedback). Transient local
   *  state owned by the container, mirroring the "Copied" pattern used
   *  elsewhere in the app (no toast/snackbar primitive exists). */
  justSaved?: boolean;
  /** A saved edit/disable is deferred to next Monday → show the "starts
   *  Monday" banner so the deferral (esp. turning a habit off) isn't invisible. */
  deferredChangesPending?: boolean;
  /** Header title. Defaults to "Your habits"; coach view passes the client's
   *  name (e.g. "Alex's habits") so it's clear whose habits are being edited. */
  title?: string;
  /** Optional intro override (coach view swaps the copy). */
  intro?: string;
  /** Optional coach-attribution eyebrow shown under the title (coach view). */
  coachSubtitle?: string;
  onBack: () => void;
  onToggle: (category: HabitCategory, next: boolean) => void;
  onTargetChange: (category: HabitCategory, next: number) => void;
  onFreqChange: (category: HabitCategory, next: number) => void;
  onLeniencyChange: (category: HabitCategory, next: number) => void;
  onSpendFreeze: () => void;
  onAdjustNutrition: () => void;
  onSave: () => void;
  onSkip?: () => void;
  testID?: string;
};

export function HabitSetupPresenter({
  configs,
  streak,
  longest,
  freezeTokens,
  atRisk,
  skipped,
  isCoach = false,
  onboarding = false,
  step,
  volumeUnit = "l",
  canSave,
  saving,
  justSaved = false,
  deferredChangesPending = false,
  title: titleProp,
  intro,
  coachSubtitle,
  onBack,
  onToggle,
  onTargetChange,
  onFreqChange,
  onLeniencyChange,
  onSpendFreeze,
  onAdjustNutrition,
  onSave,
  onSkip,
  testID = "habit-setup",
}: HabitSetupPresenterProps) {
  const t = useT();
  const { color, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const title = titleProp ?? t("train:habits.setup.yours");

  /* The sticky Save footer rides the keyboard with the cards (a
        stepper's typed value must not hide behind the keyboard or Save). */
  const body = (
    <KeyboardAvoider style={{ flex: 1 }} testID={`${testID}-keyboard`}>
      <KeyboardAwareScroll
        bottomOffset={clearFooter(76 + insets.bottom + (justSaved ? 24 : 0))}
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingTop: onboarding ? 2 : 14,
          // Extra bottom room so the last card clears the sticky Save footer.
          paddingBottom: 88,
          gap: 14,
        }}
      >
        {onboarding ? null : (
          <Text
            fontFamily="$body"
            fontSize={13}
            lineHeight={19}
            color="$text3"
            testID={`${testID}-intro`}
          >
            {intro ?? t("train:habits.setup.intro")}
          </Text>
        )}

        {coachSubtitle ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$accentTrainerText"
            testID={`${testID}-coach-subtitle`}
          >
            {coachSubtitle}
          </Text>
        ) : null}

        {deferredChangesPending ? (
          <View
            flexDirection="row"
            gap={10}
            paddingVertical={13}
            paddingHorizontal={14}
            backgroundColor="$surface"
            borderWidth={1}
            borderColor="$border"
            borderRadius={14}
            testID={`${testID}-deferred-banner`}
          >
            <View style={{ flexShrink: 0, marginTop: 1 }}>
              <IconInfo size={15} color={pick("#5A5A66", color.$text3)} />
            </View>
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$text2"
              lineHeight={17}
              flex={1}
            >
              {t("train:habits.setup.takeEffect")}{" "}
              <Text
                fontFamily="$body"
                fontSize={12}
                color="$text"
                lineHeight={17}
              >
                {t("train:habits.setup.nextMonday")}
              </Text>
              {t("train:habits.setup.deferred")}
            </Text>
          </View>
        ) : null}

        {onboarding ? null : (
          <StreakSectionPresenter
            streak={streak}
            longest={longest}
            freezeTokens={freezeTokens}
            atRisk={atRisk}
            skipped={skipped}
            onSpendFreeze={onSpendFreeze}
          />
        )}

        {HABIT_ORDER.map((category) => (
          <HabitCardPresenter
            key={category}
            config={configs[category]}
            onToggle={(next) => onToggle(category, next)}
            onTargetChange={(next) => onTargetChange(category, next)}
            onFreqChange={(next) => onFreqChange(category, next)}
            onLeniencyChange={(next) => onLeniencyChange(category, next)}
            onAdjustNutrition={onAdjustNutrition}
            isCoach={isCoach}
            volumeUnit={volumeUnit}
            testID={`${testID}-card-${category}`}
          />
        ))}

        {onboarding ? null : (
          /* Footer note — holidays live on Home (locked decision 11). */
          <View
            flexDirection="row"
            gap={10}
            paddingVertical={13}
            paddingHorizontal={14}
            marginTop={2}
            backgroundColor="$surface"
            borderWidth={1}
            borderColor="$border"
            borderRadius={14}
            testID={`${testID}-footer`}
          >
            <View style={{ flexShrink: 0, marginTop: 1 }}>
              {/* --text-4 neutral in the prototype. */}
              <IconInfo size={15} color={pick("#5A5A66", color.$text3)} />
            </View>
            <Text
              fontFamily="$body"
              fontSize={11.5}
              color="$text3"
              lineHeight={17}
              flex={1}
            >
              {t("train:habits.setup.away")}{" "}
              <Text fontFamily="$body" fontSize={11.5} color="$text2">
                {t("train:habits.setup.home")}
              </Text>{" "}
              {t("train:habits.setup.awayRest")}
            </Text>
          </View>
        )}
      </KeyboardAwareScroll>

      {/* Sticky Save footer — pinned above the bottom safe-area inset so it's
          always visible while the cards scroll. Disabled until the draft is
          dirty; shows "Saving…" while a commit is in flight. */}
      <View
        paddingHorizontal={onboarding ? 20 : 16}
        paddingTop={12}
        paddingBottom={insets.bottom + 12}
        backgroundColor="$bg"
        borderTopWidth={1}
        borderColor="$border"
        testID={`${testID}-save-footer`}
      >
        {justSaved ? (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$successText"
            textAlign="center"
            marginBottom={8}
            testID={`${testID}-saved`}
          >
            {t("train:habits.setup.saved")}
          </Text>
        ) : null}
        <Btn
          variant="filled"
          tone={isCoach ? "trainer" : "primary"}
          size="lg"
          full
          onPress={onSave}
          disabled={!canSave}
          testID={`${testID}-save`}
        >
          {saving
            ? t("train:habits.setup.saving")
            : onboarding
              ? t("train:habits.setup.continue")
              : t("train:habits.setup.save")}
        </Btn>
      </View>
    </KeyboardAvoider>
  );

  if (!onboarding) {
    return (
      <ScreenShell
        template="pushed"
        title={title}
        onBack={onBack}
        backTestID={`${testID}-back`}
        testID={testID}
      >
        {body}
      </ScreenShell>
    );
  }

  return (
    <View flex={1} paddingTop={insets.top} testID={testID}>
      <HeaderBar
        large
        eyebrow={step ?? t("train:habits.setup.step")}
        title={title}
        sub={intro ?? t("train:habits.setup.intro")}
        leading={
          <IconBtn
            icon={<IconBack size={18} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("back")}
            testID={`${testID}-back`}
          />
        }
        trailing={
          onSkip ? (
            <Btn variant="ghost" tone="primary" size="md" onPress={onSkip}>
              {t("train:habits.setup.skip")}
            </Btn>
          ) : undefined
        }
      />

      {body}
    </View>
  );
}
