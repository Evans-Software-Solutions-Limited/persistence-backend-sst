import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { Card } from "@/ui/components/foundation/Card";
import type { TogetherWorkoutReview } from "@/domain/ports/togetherWorkout.port";
import { kgToLb, weightInUnit, type WeightUnit } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
import { displayLocale, plainNumber } from "@/shared/utils/locale";
import { omissionText } from "@/domain/services/togetherOmissions";

export interface TogetherRecoveryPresenterProps {
  name: string;
  review: TogetherWorkoutReview | null;
  busy: boolean;
  available: boolean;
  error: string;
  exerciseNames: Readonly<Record<string, string>>;
  onReview(): void;
  onSave(): void;
  onDone(): void;
  onDiscard?(): void;
  /** The athlete's weight-display preference (PER-98); defaults to kg. */
  weightUnit?: WeightUnit;
}
const Copy = ({ children }: { children: React.ReactNode }) => (
  <Text fontFamily="$body" fontSize={13} lineHeight={20} color="$text2">
    {children}
  </Text>
);
/** The review page's header title. */
export function togetherRecoveryTitle(
  review: { status: string } | null | undefined,
): string {
  switch (review?.status) {
    case "finished_empty":
      return t("together:review.finished");
    case "saved":
      return t("together:review.workoutSaved");
    default:
      return t("together:review.title");
  }
}

/** Reviewed recovery heading/card/action layout; explicit review replaces prototype auto-save. */
export function TogetherRecoveryPresenter(p: TogetherRecoveryPresenterProps) {
  const t = useT();
  const saved =
    p.review?.status === "saved" || p.review?.status === "finished_empty";
  const sets =
    p.review?.execution.exercises.flatMap((e) =>
      e.skipped ? [] : e.sets.filter((s) => s.completed),
    ) ?? [];
  const volume = sets.reduce((n, s) => n + s.reps * s.weightKg, 0);
  const unit = p.weightUnit ?? "kg";
  const volumeText =
    unit === "lb"
      ? Math.round(kgToLb(volume)).toLocaleString(displayLocale())
      : volume.toLocaleString(displayLocale());
  return (
    <View gap={16} testID="together-recovery">
      <Copy>{p.name}</Copy>
      <Card>
        <View gap={12}>
          <Text fontFamily="$display" fontSize={17} color="$text">
            {saved
              ? p.review?.status === "finished_empty"
                ? t("together:review.finishedEmpty")
                : t("together:review.savedWith", { count: sets.length })
              : p.review
                ? t("together:review.ready")
                : t("together:review.onDevice")}
          </Text>
          {p.review?.retainedLocalChanges && (
            <Copy>
              {saved
                ? t("together:review.retainedSaved")
                : t("together:review.retained")}
            </Copy>
          )}
          {p.review ? (
            <>
              <Copy>
                {t("together:review.completed", {
                  count: sets.length,
                  volume: volumeText,
                  unit,
                })}
              </Copy>
              {p.review.execution.exercises.map((e) => {
                const plan = p.review!.plan.exercises.find(
                  (row) => row.planExerciseId === e.planExerciseId,
                );
                const id = e.substituteExerciseId ?? plan?.exerciseId;
                return (
                  <View key={e.planExerciseId} gap={4}>
                    <Text fontFamily="$body" color="$text">
                      {id
                        ? (p.exerciseNames[id] ?? t("together:exercise"))
                        : t("together:exercise")}
                      {e.skipped ? ` · ${t("together:view.skipped")}` : ""}
                    </Text>
                    {!e.skipped &&
                      e.sets
                        .filter((s) => s.completed)
                        .map((s, i) => (
                          <Copy key={s.setId}>
                            {t("together:review.setLine", {
                              number: i + 1,
                              reps: s.reps,
                              weight: plainNumber(
                                weightInUnit(s.weightKg, unit),
                              ),
                              unit,
                            })}
                          </Copy>
                        ))}
                  </View>
                );
              })}
              {p.review.omissions.map((value) => (
                <Copy key={value}>
                  {t("together:review.kept", { what: omissionText(value) })}
                </Copy>
              ))}
              <Copy>
                {saved
                  ? p.review.status === "finished_empty"
                    ? t("together:review.noneSaved")
                    : t("together:review.accepted")
                  : t("together:review.uploaded")}
              </Copy>
              {p.review.effectsPending && (
                <Copy>{t("together:review.effects")}</Copy>
              )}
            </>
          ) : (
            <Copy>{t("together:review.connect")}</Copy>
          )}
        </View>
      </Card>
      {p.error !== "" && (
        <Text color="$warningText" accessibilityRole="alert">
          {p.error}
        </Text>
      )}
      {saved ? (
        <Btn full disabled={p.busy || !p.available} onPress={p.onDone}>
          {t("together:continue")}
        </Btn>
      ) : (
        <>
          <Btn full disabled={p.busy || !p.available} onPress={p.onReview}>
            {p.busy
              ? t("together:review.working")
              : p.review
                ? t("together:review.refresh")
                : t("together:review.mine")}
          </Btn>
          {p.review && (
            <Btn
              full
              variant="outline"
              disabled={p.busy || !p.available}
              onPress={p.onSave}
            >
              {t("together:review.save")}
            </Btn>
          )}
          {p.onDiscard && (
            <Btn
              full
              variant="ghost"
              tone="error"
              disabled={p.busy}
              onPress={p.onDiscard}
            >
              {t("together:discard")}
            </Btn>
          )}
          <Copy>{t("together:review.everyone")}</Copy>
        </>
      )}
    </View>
  );
}
