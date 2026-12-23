import type { WorkoutFormState } from "@/ui/hooks/useWorkoutForm";

import {
  WorkoutFormBody,
  type WorkoutSetEditorProps,
} from "@/ui/presenters/WorkoutFormBody";
import { useT } from "@/ui/hooks/useT";

/**
 * <WorkoutCreatorPresenter> — v3 restyle onto the foundation kit + prototype
 * (~/Downloads/handoff/design-source/screens/workout-creator.jsx),
 * VISUAL LAYER ONLY (CLUSTER6_BRIEF #4a): every prop/callback/testID below
 * is unchanged. Editor === creator (design.md § 9), so the actual form body
 * is the shared `WorkoutFormBody` — this presenter only supplies the
 * creator-specific copy (header title, back testID, save label, owner-toggle
 * subtitle).
 */

interface WorkoutCreatorPresenterProps extends WorkoutSetEditorProps {
  readonly formState: WorkoutFormState;
  readonly isSubmitting: boolean;
  readonly hasAttemptedSubmit: boolean;
  readonly submitError: string | null;
  readonly pickerVisible: boolean;
  /**
   * Coach authoring context (route `?ctx=coach`). Drives the owner-visibility
   * toggle: shown only for coaches; athletes never see it (workout stays
   * personal / `showInOwnerLibrary` true).
   */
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
}

export function WorkoutCreatorPresenter(props: WorkoutCreatorPresenterProps) {
  const t = useT();
  return (
    <WorkoutFormBody
      {...props}
      headerTitle={t("train:workoutForm.createTitle")}
      backTestID="creator-back-button"
      saveLabel={t("train:workoutForm.save")}
      ownerToggleSub={t("train:workoutForm.creatorOwnerHint")}
    />
  );
}
