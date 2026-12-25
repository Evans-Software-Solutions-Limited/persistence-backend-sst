import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";

import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import type { ApiError } from "@/shared/errors";
import type { WorkoutFormState } from "@/ui/hooks/useWorkoutForm";
import { Btn } from "@/ui/components/foundation";
import { IconAlert } from "@/ui/components/icons";
import {
  WorkoutFormBody,
  type WorkoutSetEditorProps,
} from "@/ui/presenters/WorkoutFormBody";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <WorkoutEditorPresenter> — v3 restyle onto the foundation kit + prototype
 * (~/Downloads/handoff/design-source/screens/workout-creator.jsx),
 * VISUAL LAYER ONLY (CLUSTER6_BRIEF #4a): every prop/callback/testID below
 * is unchanged. Editor === creator (design.md § 9) — the ready-state form is
 * the shared `WorkoutFormBody`; this presenter additionally owns the
 * `isLoading` / `loadError` early-return screens (restyled lightly, testIDs
 * kept: `editor-loading`, `editor-error`, `editor-error-back-button`).
 */

interface WorkoutEditorPresenterProps extends WorkoutSetEditorProps {
  readonly formState: WorkoutFormState;
  readonly isSubmitting: boolean;
  readonly hasAttemptedSubmit: boolean;
  readonly submitError: string | null;
  readonly pickerVisible: boolean;
  readonly isLoading: boolean;
  readonly loadError: ApiError | null;
  /** Coach editing context (`?ctx=coach`) → show the owner-visibility toggle. */
  readonly isCoachContext: boolean;
  readonly onSetName: (value: string) => void;
  readonly onSetDescription: (value: string) => void;
  readonly onSetVisibility: (value: WorkoutFormState["visibility"]) => void;
  readonly onSetShowInOwnerLibrary: (value: boolean) => void;
  readonly onAddExerciseTap: () => void;
  readonly onClosePicker: () => void;

  readonly onAddExercises: (exercises: any[]) => void;

  readonly onAddSuperset: (exercises: any[]) => void;
  readonly onRemoveExercise: (exerciseId: string) => void;
  readonly onExerciseConfigChange: (
    exerciseId: string,
    field: string,
    value: number,
  ) => void;
  readonly onMoveExercise?: (exerciseId: string, direction: -1 | 1) => void;
  readonly onReorderExercise?: (exerciseId: string, toPosition: number) => void;
  readonly onSubmit: () => void;
  readonly onCancel: () => void;
  readonly onGoBackFromError: () => void;
}

export function WorkoutEditorPresenter({
  isLoading,
  loadError,
  onGoBackFromError,
  ...rest
}: WorkoutEditorPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  if (isLoading) {
    return (
      <ScreenShell
        template="sheet"
        title={t("train:workoutForm.editTitle")}
        onClose={onGoBackFromError}
        closeLabel={t("cancel")}
        closeTestID="editor-back-button"
        bottomInset
      >
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          testID="editor-loading"
        >
          <PLogoDrawLoader />
          <Text fontFamily="$body" fontSize={13} color="$text2" marginTop={12}>
            {t("train:workoutForm.loading")}
          </Text>
        </View>
      </ScreenShell>
    );
  }

  if (loadError) {
    return (
      <ScreenShell
        template="sheet"
        title={t("train:workoutForm.editTitle")}
        onClose={onGoBackFromError}
        closeLabel={t("cancel")}
        closeTestID="editor-back-button"
        bottomInset
      >
        <View
          flex={1}
          alignItems="center"
          justifyContent="center"
          paddingHorizontal={24}
          gap={8}
          testID="editor-error"
        >
          <IconAlert size={48} color={color.$errorText} />
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            color="$text"
          >
            {t("train:workout.failedToLoadOne")}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            textAlign="center"
            marginBottom={8}
          >
            {t("train:workoutForm.tryLater")}
          </Text>
          <Btn
            variant="filled"
            tone="primary"
            onPress={onGoBackFromError}
            testID="editor-error-back-button"
          >
            {t("train:workoutForm.goBack")}
          </Btn>
        </View>
      </ScreenShell>
    );
  }

  return (
    <WorkoutFormBody
      {...rest}
      headerTitle={t("train:workoutForm.editTitle")}
      backTestID="editor-back-button"
      saveLabel={t("train:workoutForm.update")}
      ownerToggleSub={t("train:workoutForm.editorOwnerHint")}
    />
  );
}
