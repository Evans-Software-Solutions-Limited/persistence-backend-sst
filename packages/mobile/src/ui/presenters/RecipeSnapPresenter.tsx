import { ScreenShell } from "@/ui/components/ScreenShell";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { useT } from "@/ui/hooks/useT";

/**
 * <RecipeSnapPresenter> — Snap-a-recipe-photo (recipes.jsx `SnapRecipePhoto`,
 * full-screen route rather than a bottom sheet — a recipe photo capture
 * needs the same reliable-scroll/keyboard posture as the create form it
 * hands off to). AI-GATED. Mirrors <SnapAISheetPresenter>'s permission/
 * recognizing/error stage shapes; a successful extraction hands off straight
 * to the create-recipe form (no separate preview stage — the form IS the
 * review step) rather than the prototype's inline preview card.
 *
 * PER-165 (Brad, 2 Dec): the capture stage (in-app camera, shutter, library
 * button, hint) is gone — the camera or library opens from the Add-recipe
 * menu's one tap, before this screen. `permission` shows when camera access
 * was refused.
 *
 * Implements: specs/milestones (Recipes AI PR3 brief) § F. Snap-a-recipe-photo
 */

export type RecipeSnapStage = "permission" | "extracting" | "error";

export type RecipeSnapPresenterProps = {
  stage: RecipeSnapStage;
  /** True when offline — the permission stage shows the offline copy instead
   * of its camera buttons (the AI call couldn't succeed anyway). */
  offline: boolean;
  /** Permission stage: ask for camera access again, then open the camera. */
  onRequestPermission: () => void;
  /** Permission stage: open the photo library instead. */
  onPickFromLibrary: () => void;
  errorMessage: string | null;
  onRetry: () => void;
  onChooseAnother: () => void;
  onBack: () => void;
  testID?: string;
};

function PermissionStage({
  offline,
  onRequestPermission,
  onPickFromLibrary,
}: Pick<
  RecipeSnapPresenterProps,
  "offline" | "onRequestPermission" | "onPickFromLibrary"
>) {
  const t = useT();
  if (offline) {
    return (
      <View gap={16} testID="recipe-snap-offline">
        <Text fontFamily="$body" fontSize={14} color="$text2">
          {t("fuel:recipeSnap.offline")}
        </Text>
      </View>
    );
  }

  return (
    <View gap={16} testID="recipe-snap-permission">
      <Text fontFamily="$body" fontSize={14} color="$text2">
        {t("fuel:recipeSnap.permission")}
      </Text>
      <Btn
        variant="filled"
        tone="gold"
        size="lg"
        full
        onPress={onRequestPermission}
        testID="recipe-snap-grant"
      >
        {t("fuel:snap.enableCamera")}
      </Btn>
      <Btn
        variant="outline"
        tone="gold"
        size="md"
        full
        onPress={onPickFromLibrary}
        testID="recipe-snap-pick-library-no-permission"
      >
        {t("fuel:snap.library")}
      </Btn>
    </View>
  );
}

export function RecipeSnapPresenter({
  stage,
  offline,
  onRequestPermission,
  onPickFromLibrary,
  errorMessage,
  onRetry,
  onChooseAnother,
  onBack,
  testID = "recipe-snap-screen",
}: RecipeSnapPresenterProps) {
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      bottomInset
      title={t("fuel:recipeSnap.title")}
      onBack={onBack}
      backTestID="recipe-snap-back"
      testID={testID}
    >
      <View flex={1} padding={16} gap={14}>
        {stage === "permission" ? (
          <PermissionStage
            offline={offline}
            onRequestPermission={onRequestPermission}
            onPickFromLibrary={onPickFromLibrary}
          />
        ) : stage === "extracting" ? (
          <View
            flex={1}
            alignItems="center"
            justifyContent="center"
            gap={12}
            testID="recipe-snap-extracting"
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$text"
            >
              {t("fuel:recipeSnap.reading")}
            </Text>
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {t("fuel:recipeSnap.recognising")}
            </Text>
          </View>
        ) : (
          <View gap={16} testID="recipe-snap-error">
            <Text fontFamily="$body" fontSize={14} color="$text2">
              {errorMessage ?? t("fuel:recipeSnap.failed")}
            </Text>
            <Btn
              variant="filled"
              tone="gold"
              size="lg"
              full
              onPress={onRetry}
              testID="recipe-snap-retry"
            >
              {t("retry")}
            </Btn>
            <Btn
              variant="outline"
              tone="gold"
              size="md"
              full
              onPress={onChooseAnother}
              testID="recipe-snap-choose-another"
            >
              {t("fuel:snap.chooseAnother")}
            </Btn>
          </View>
        )}
      </View>
    </ScreenShell>
  );
}
