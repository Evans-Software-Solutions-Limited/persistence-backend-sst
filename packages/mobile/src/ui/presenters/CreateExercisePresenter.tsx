import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import { LinearGradient } from "expo-linear-gradient";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  clearFooter,
  KeyboardAwareScroll,
} from "@/ui/components/foundation/KeyboardAwareScroll";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";

import {
  ExerciseFormFields,
  EMPTY_NEW_EXERCISE,
  LEVELS,
  type LevelLabel,
  type NewExerciseInput,
} from "@/ui/components/exercises/ExerciseFormFields";
import { Btn, Pill } from "@/ui/components/foundation";
import type { PillTone } from "@/ui/components/foundation";
import { IconCheck } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import {
  EQUIPMENT_TEXT_KEYS,
  LEVEL_TEXT_KEYS,
  MUSCLE_TEXT_KEYS,
} from "@/ui/components/exercises/ExerciseFormFields/exerciseForm";

/**
 * <CreateExercisePresenter> — full-screen "add a custom exercise" flow.
 *
 * Source: ~/Downloads/handoff/design-source/screens/create-exercise.jsx (form
 * sections + preview chip + footer), rendered full-screen rather than in a
 * BottomSheet.
 * Spec: specs/04-workout-management/design.md § <CreateExercisePresenter>
 *       requirements.md STORY-006
 *
 * **Revised 2026-06-03 (Phase 04.3):** moved off the `<BottomSheet>` to a
 * full-screen route. The prototype + 04.3 spec called for a sheet, but the
 * 8-section form needs reliable scrolling + keyboard handling, which the gorhom
 * sheet kept fighting on device (Brad's review). Full-screen matches the legacy
 * exercise-creator AND the 04.6 editor (both full-screen), reuses the same
 * <ExerciseFormFields>, and a plain ScrollView scrolls without gorhom gymnastics.
 *
 * Composes <ExerciseFormFields> (the 7 form sections) + the live PREVIEW chip,
 * with a fixed header (close + title) and a sticky Cancel/Save footer. On a
 * successful save the Save button flips to "Saved ✓" for 700ms (AC 6.5) before
 * the screen pops.
 */

/** How long the "Saved ✓" affirmation shows before the screen closes. */
export const SAVED_AFFIRMATION_MS = 700;

/** Total level → pill-tone map (derived from LEVELS) — no per-render fallback
 * branch, since `value.level` is always a valid LevelLabel. */
const LEVEL_TONE = Object.fromEntries(
  LEVELS.map((l) => [l.id, l.tone]),
) as Record<LevelLabel, PillTone>;

export type CreateExerciseProps = {
  /** Navigate back (pop the route). */
  onClose: () => void;
  /** Throws (or rejects) on failure — the screen then stays open and the
   * affirmation is suppressed; the container surfaces the error. */
  onSave: (input: NewExerciseInput) => Promise<void>;
};

export function CreateExercisePresenter({
  onClose,
  onSave,
}: CreateExerciseProps) {
  const { color } = usePalette();
  const t = useT();
  const [value, setValue] = useState<NewExerciseInput>(EMPTY_NEW_EXERCISE);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Synchronous "a save is in flight (or succeeded)" guard. State can't guard a
  // double-tap: Pressable.onPress doesn't await, so a second tap queued before
  // the first `await onSave` yields would pass a state-based check (the disabled
  // re-render isn't committed yet) and submit twice — two local-* exercises +
  // two queued POSTs. The ref flips synchronously before the await; it stays set
  // through the success affirmation and resets only on a failed attempt.
  const inFlightRef = useRef(false);
  // Guards against `onClose` (router.back) firing twice — e.g. the post-save
  // affirmation timer AND a manual Cancel/Back during the 700ms wait, which
  // would pop an extra screen.
  const closedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  /** Close exactly once: cancel any pending affirmation timer, then pop. Bound
   * to Back + Cancel AND used as the affirmation timer's callback, so manual
   * close during the 700ms wait can't double-fire router.back(). */
  const handleClose = useCallback(() => {
    if (closedRef.current) return;
    closedRef.current = true;
    clearTimer();
    onClose();
  }, [clearTimer, onClose]);

  useEffect(() => clearTimer, [clearTimer]);

  const nameEmpty = value.name.trim().length === 0;
  const saveDisabled = nameEmpty || saving || saved;

  const handleSave = useCallback(async () => {
    if (inFlightRef.current || nameEmpty) return;
    inFlightRef.current = true;
    setSaving(true);
    try {
      await onSave(value);
      setSaved(true);
      timerRef.current = setTimeout(handleClose, SAVED_AFFIRMATION_MS);
    } catch {
      // Container already surfaced the failure (Alert). Keep the screen open
      // with the form intact and re-arm so the user can retry.
      inFlightRef.current = false;
    } finally {
      setSaving(false);
    }
  }, [nameEmpty, onSave, value, handleClose]);

  const levelTone = LEVEL_TONE[value.level];
  const secondaries = value.secondaryMuscleLabels;

  return (
    <ScreenShell
      template="pushed"
      bottomInset
      title={t("train:exercise.create.title")}
      onBack={handleClose}
      testID="create-exercise-screen"
    >
      <KeyboardAvoider style={{ flex: 1 }}>
        <KeyboardAwareScroll
          bottomOffset={clearFooter(72)}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 20, paddingBottom: 32, gap: 16 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          showsVerticalScrollIndicator={false}
          testID="create-exercise-scroll"
        >
          <ExerciseFormFields
            value={value}
            onChange={setValue}
            showsPhoto={false}
          />

          {/* Live preview chip */}
          <LinearGradient
            colors={[color.$primaryDim, color.$cardRaised]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 12 }}
          >
            <View
              paddingHorizontal={14}
              paddingVertical={12}
              borderRadius={12}
              borderWidth={1}
              borderColor="$primaryDim"
            >
              <Text
                fontFamily="$display"
                fontSize={10.5}
                fontWeight="600"
                letterSpacing={1.7}
                textTransform="uppercase"
                color="$primaryText"
                marginBottom={6}
              >
                {t("train:exercise.create.preview")}
              </Text>
              <Text
                fontFamily="$display"
                fontWeight="700"
                fontSize={16}
                color="$text"
              >
                {value.name.trim() || t("train:exercise.create.previewName")}
              </Text>
              <View flexDirection="row" flexWrap="wrap" gap={5} marginTop={8}>
                <Pill tone="primary" size="xs">
                  {t(MUSCLE_TEXT_KEYS[value.primaryMuscleLabel]).toUpperCase()}
                </Pill>
                <Pill tone="neutral" size="xs">
                  {t(EQUIPMENT_TEXT_KEYS[value.equipmentLabel]).toUpperCase()}
                </Pill>
                <Pill tone={levelTone} size="xs">
                  {t(LEVEL_TEXT_KEYS[value.level]).toUpperCase()}
                </Pill>
                {secondaries.slice(0, 2).map((m) => (
                  <Pill key={m} tone="neutral" size="xs">
                    {t(MUSCLE_TEXT_KEYS[m]).toUpperCase()}
                  </Pill>
                ))}
                {secondaries.length > 2 ? (
                  <Pill tone="neutral" size="xs">
                    {`+${secondaries.length - 2}`}
                  </Pill>
                ) : null}
              </View>
            </View>
          </LinearGradient>
        </KeyboardAwareScroll>

        {/* Footer lives INSIDE the KeyboardAvoidingView so iOS `padding` lifts
            it above the keyboard too — the name input autoFocuses, so the
            keyboard is up on entry and a sibling-to-KAV footer would leave Save
            occluded. Still a sticky footer: the ScrollView is flex:1 above it. */}
        <View
          flexDirection="row"
          gap={10}
          paddingHorizontal={20}
          paddingTop={12}
          paddingBottom={8}
          borderTopWidth={1}
          borderColor="$border"
        >
          <View flex={1}>
            <Btn
              variant="outline"
              tone="primary"
              size="lg"
              full
              onPress={handleClose}
              testID="create-exercise-cancel"
            >
              {t("cancel")}
            </Btn>
          </View>
          <View flex={2}>
            <Btn
              variant="filled"
              tone="primary"
              size="lg"
              full
              icon={<IconCheck size={15} strokeWidth={2.5} />}
              onPress={handleSave}
              disabled={saveDisabled}
              testID="create-exercise-save"
            >
              {saved
                ? t("train:exercise.create.saved")
                : t("train:exercise.create.save")}
            </Btn>
          </View>
        </View>
      </KeyboardAvoider>
    </ScreenShell>
  );
}
