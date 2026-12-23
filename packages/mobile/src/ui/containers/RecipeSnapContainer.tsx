import { useCallback, useEffect, useRef, useState } from "react";
import { router } from "expo-router";
import { useAddRecipeMenu } from "@/state/add-recipe-menu";
import type { SnapPhoto, SnapStart } from "@/state/fuel-sheets";
import { useRecipeDraft } from "@/state/recipe-draft";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useNutritionAiGate } from "@/ui/hooks/useNutritionAiGate";
import { useExtractRecipePhoto } from "@/ui/hooks/useExtractRecipePhoto";
import {
  captureSnapPhoto,
  chooseAndCaptureSnapPhoto,
  SNAP_CAMERA_UNAVAILABLE_KEY,
  SNAP_PHOTO_UNREADABLE_KEY,
  type SnapCaptureResult,
} from "@/ui/hooks/useSnapPhotoCapture";
import {
  RecipeSnapPresenter,
  type RecipeSnapStage,
} from "@/ui/presenters/RecipeSnapPresenter";
import { useT } from "@/ui/hooks/useT";

/**
 * <RecipeSnapContainer> — Snap-a-recipe-photo (recipes.jsx `SnapRecipePhoto`,
 * Recipes AI PR3 § F). A full-screen route whose confirm step is the
 * create-recipe form itself (via `useRecipeDraft`). ONLINE-ONLY, never-queued
 * AI call, like the Snap sheet.
 *
 * PER-165 (Brad, 2 Dec): no capture screen. The Add-recipe menu runs the
 * one-tap Take photo / Choose from photo library choice (`useSnapPhotoCapture`,
 * the same core as the Snap sheet: permission, phone camera or library,
 * downscale ≤1080px long edge, JPEG 0.7) and opens this screen with the outcome
 * (`useAddRecipeMenu().snapStart`): a photo goes straight to extracting; a
 * refused camera shows the denied stage; a camera that couldn't open or a photo
 * that couldn't be read shows the error stage. Opened with nothing (a stray
 * visit), it goes back.
 *
 * AI-gated: <AddRecipeMenuContainer> gates on online + `aiGate.allowed`
 * before the camera opens; in-screen captures re-check defensively.
 *
 * Every extraction bumps a request id, and so does leaving the screen; a
 * response whose id is no longer current is dropped, so a late extraction can
 * never seed the form or navigate for an earlier photo (Inspector Brad, #608).
 *
 * Implements: specs/milestones (Recipes AI PR3 brief) § F. Snap-a-recipe-photo
 */

/** The error stage's messages, held as keys so they follow the language. */
type SnapErrorKey =
  | typeof SNAP_CAMERA_UNAVAILABLE_KEY
  | typeof SNAP_PHOTO_UNREADABLE_KEY
  | "fuel:recipeSnap.offline"
  | "fuel:recipeSnap.noRecipe"
  | "fuel:recipeSnap.limit"
  | "fuel:recipeSnap.failed";

/** Same copy the presenter's offline state shows. */
const OFFLINE = "fuel:recipeSnap.offline";

function stageFor(start: SnapStart | null): RecipeSnapStage {
  if (start?.kind === "photo") return "extracting";
  if (start?.kind === "cameraDenied" || !start) return "permission";
  return "error";
}

function errorFor(start: SnapStart | null): SnapErrorKey | null {
  if (start?.kind === "cameraUnavailable") return SNAP_CAMERA_UNAVAILABLE_KEY;
  if (start?.kind === "photoUnreadable") return SNAP_PHOTO_UNREADABLE_KEY;
  return null;
}

export function RecipeSnapContainer() {
  const t = useT();
  const online = useOnlineStatus();
  const aiGate = useNutritionAiGate();
  const setSeed = useRecipeDraft((s) => s.setSeed);
  const extractRecipePhoto = useExtractRecipePhoto();

  // What the menu handed over, read once at mount.
  const [initialStart] = useState(() => useAddRecipeMenu.getState().snapStart);
  const [stage, setStage] = useState<RecipeSnapStage>(() =>
    stageFor(initialStart),
  );
  const [errorKey, setErrorMessage] = useState<SnapErrorKey | null>(() =>
    errorFor(initialStart),
  );
  // Retained so "Retry" can re-send the same photo without recapturing.
  const lastPhotoRef = useRef<SnapPhoto | null>(null);
  // One in-screen choice at a time.
  const capturingRef = useRef(false);
  // The current extraction; older responses (and any after leaving) drop.
  const requestIdRef = useRef(0);

  const onBack = useCallback(() => router.back(), []);

  const { mutate } = extractRecipePhoto;
  const runExtract = useCallback(
    async (photo: SnapPhoto) => {
      const requestId = ++requestIdRef.current;
      lastPhotoRef.current = photo;
      setStage("extracting");
      const result = await mutate(photo.base64, photo.mediaType);
      if (requestId !== requestIdRef.current) return;
      if (result.status === "ok") {
        const recipe = result.recipe;
        setSeed({
          title: recipe.title,
          servings: recipe.servings,
          instructions:
            recipe.steps.length > 0
              ? recipe.steps.map((step, i) => `${i + 1}. ${step}`).join("\n")
              : null,
          ingredients: recipe.ingredients.map((ing) => ({
            name: ing.name,
            quantity: ing.quantity,
            unit: ing.unit,
          })),
          source: "snap",
        });
        router.replace("/(app)/fuel/recipe-create" as never);
        return;
      }
      if (result.status === "unreadable") {
        setErrorMessage("fuel:recipeSnap.noRecipe");
      } else if (result.status === "limit") {
        setErrorMessage("fuel:recipeSnap.limit");
      } else {
        setErrorMessage("fuel:recipeSnap.failed");
      }
      setStage("error");
    },
    [mutate, setSeed],
  );

  // Mount: use the hand-over once. Leaving drops any extraction in flight.
  const runExtractRef = useRef(runExtract);
  runExtractRef.current = runExtract;
  useEffect(() => {
    useAddRecipeMenu.getState().setSnapStart(null);
    if (!initialStart) router.back();
    else if (initialStart.kind === "photo") {
      void runExtractRef.current(initialStart.photo);
    }
    return () => {
      requestIdRef.current += 1;
    };
  }, [initialStart]);

  /** Apply a capture made from this screen. Cancel leaves it as it is. */
  const applyCapture = useCallback(
    (result: SnapCaptureResult) => {
      if (result.status === "photo") {
        void runExtract(result.photo);
        return;
      }
      if (result.status === "cancelled") return;
      requestIdRef.current += 1;
      lastPhotoRef.current = null;
      if (result.status === "cameraDenied") {
        setStage("permission");
        return;
      }
      setErrorMessage(
        result.status === "cameraUnavailable"
          ? SNAP_CAMERA_UNAVAILABLE_KEY
          : SNAP_PHOTO_UNREADABLE_KEY,
      );
      setStage("error");
    },
    [runExtract],
  );

  const { allowed } = aiGate;
  const captureInScreen = useCallback(
    async (capture: () => Promise<SnapCaptureResult>) => {
      // Defensive re-guard: entitlement/connectivity can change while open.
      if (!allowed || !online) return;
      if (capturingRef.current) return;
      capturingRef.current = true;
      try {
        applyCapture(await capture());
      } finally {
        capturingRef.current = false;
      }
    },
    [allowed, online, applyCapture],
  );

  // "Choose another photo": the same one-tap choice, over this screen.
  const onChooseAnother = useCallback(async () => {
    if (!online) {
      requestIdRef.current += 1;
      setErrorMessage(OFFLINE);
      setStage("error");
      return;
    }
    await captureInScreen(chooseAndCaptureSnapPhoto);
  }, [online, captureInScreen]);

  const onRetry = useCallback(() => {
    const last = lastPhotoRef.current;
    if (!last) {
      // No photo yet (camera couldn't open, unreadable photo): choose again.
      void onChooseAnother();
      return;
    }
    void runExtract(last);
  }, [onChooseAnother, runExtract]);

  return (
    <RecipeSnapPresenter
      stage={stage}
      offline={!online}
      onRequestPermission={() =>
        void captureInScreen(() => captureSnapPhoto("camera"))
      }
      onPickFromLibrary={() =>
        void captureInScreen(() => captureSnapPhoto("library"))
      }
      errorMessage={errorKey === null ? null : t(errorKey)}
      onRetry={onRetry}
      onChooseAnother={() => void onChooseAnother()}
      onBack={onBack}
    />
  );
}
