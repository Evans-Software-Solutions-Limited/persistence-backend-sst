import { t } from "@persistence/i18n";
import { useCallback, useEffect, useState } from "react";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { BottomSheet } from "@/ui/components/foundation/BottomSheet";
import { Btn } from "@/ui/components/foundation/Btn";
import { IconCheck } from "@/ui/components/icons";
import { useSwapWorkoutSheet } from "@/state/swap-workout-sheet";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useCloseAfterSave } from "@/ui/hooks/useCloseAfterSave";
import { useT } from "@/ui/hooks/useT";
import { aroundPlaceholder } from "./aroundPlaceholder";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <SwapWorkoutSheet> — coach replaces the workout on an open assignment (M18).
 * Root-mounted; opened from a Client Detail Upcoming-sessions row. The coach
 * picks one of their own (or a public) workouts → `api.swapClientWorkoutAssignment`
 * (`PATCH .../workout-assignments/:id`). Online-direct, like the other coach
 * writes. Mirrors <AssignWorkoutSheet>'s picker.
 */

/** Map a swap failure code to friendly copy. Exported for testing. */
export function swapWorkoutErrorCopy(programCode: string | undefined): string {
  switch (programCode) {
    case "invalid_workout":
      return t("coach:swap.notYours");
    case "same_workout":
      return t("coach:swap.same");
    case "not_swappable":
      return t("coach:swap.started");
    case "not_found":
      return t("coach:swap.gone");
    case "not_your_client":
      return t("coach:swap.notClient");
    default:
      return t("coach:swap.failed");
  }
}

export function SwapWorkoutSheet() {
  const { color } = usePalette();
  const t = useT();
  const open = useSwapWorkoutSheet((s) => s.open);
  const clientId = useSwapWorkoutSheet((s) => s.clientId);
  const assignmentId = useSwapWorkoutSheet((s) => s.assignmentId);
  const currentName = useSwapWorkoutSheet((s) => s.currentName);
  const onSwapped = useSwapWorkoutSheet((s) => s.onSwapped);
  const closeSheet = useSwapWorkoutSheet((s) => s.closeSheet);
  const startSave = useCloseAfterSave(open, closeSheet);

  const { api } = useAdapters();

  const [workouts, setWorkouts] = useState<{ id: string; name: string }[]>([]);
  const [workoutId, setWorkoutId] = useState<string | null>(null);
  const [error, setError] = useState<{
    code: Parameters<typeof swapWorkoutErrorCopy>[0];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) {
      setWorkoutId(null);
      setError(null);
      setSubmitting(false);
      return;
    }
    let alive = true;
    void (async () => {
      const result = await api.getWorkouts({ type: "mine" });
      if (alive && result.ok) {
        setWorkouts(
          result.value.workouts.map((w) => ({ id: w.id, name: w.name })),
        );
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, api]);

  const canSwap =
    clientId !== null &&
    assignmentId !== null &&
    workoutId !== null &&
    !submitting;

  const handleSwap = useCallback(async () => {
    if (clientId === null || assignmentId === null || workoutId === null)
      return;
    setError(null);
    setSubmitting(true);
    const save = startSave();
    const result = await api.swapClientWorkoutAssignment(
      clientId,
      assignmentId,
      { workoutId },
    );
    setSubmitting(false);
    if (result.ok) {
      onSwapped?.();
      save.close();
      return;
    }
    setError({ code: result.error.programCode });
  }, [api, clientId, assignmentId, workoutId, onSwapped, startSave]);

  const replacing = aroundPlaceholder(
    (name) => t("coach:swap.replacingWith", { name }),
    currentName ?? "",
  );

  return (
    <BottomSheet
      visible={open}
      onClose={closeSheet}
      title={t("coach:swap.title")}
      accent="trainer"
      height="default"
    >
      <View gap={16} testID="swap-workout-sheet">
        {currentName ? (
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {replacing.before}
            <Text color="$text">{currentName}</Text>
            {replacing.after}
          </Text>
        ) : null}

        <View gap={8}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
          >
            {t("coach:calendar.workout")}
          </Text>
          {workouts.length === 0 ? (
            <Text fontFamily="$body" fontSize={13} color="$text3">
              {t("coach:swap.none")}
            </Text>
          ) : (
            workouts.map((w) => {
              const selected = w.id === workoutId;
              return (
                <Pressable
                  key={w.id}
                  onPress={() => setWorkoutId(w.id)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  testID={`swap-workout-${w.id}`}
                  style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
                >
                  <View
                    flexDirection="row"
                    alignItems="center"
                    gap={12}
                    padding={12}
                    borderRadius={12}
                    borderWidth={1}
                    borderColor={selected ? "$accentTrainerLine" : "$border"}
                    backgroundColor={
                      selected ? "$accentTrainerDim" : "$surface2"
                    }
                  >
                    <Text
                      flex={1}
                      fontFamily="$display"
                      fontWeight="600"
                      fontSize={14}
                      color="$text"
                      numberOfLines={1}
                    >
                      {w.name}
                    </Text>
                    {selected ? (
                      <IconCheck size={16} color={color.$accentTrainerText} />
                    ) : null}
                  </View>
                </Pressable>
              );
            })
          )}
        </View>

        {error ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$errorText"
            testID="swap-workout-error"
          >
            {swapWorkoutErrorCopy(error.code)}
          </Text>
        ) : null}

        <Btn
          variant="filled"
          tone="trainer"
          disabled={!canSwap}
          onPress={handleSwap}
          testID="swap-workout-submit"
        >
          {submitting ? t("coach:swap.swapping") : t("coach:swap.title")}
        </Btn>
      </View>
    </BottomSheet>
  );
}
