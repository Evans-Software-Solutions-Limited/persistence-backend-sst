import { useCallback, useState } from "react";
import { router } from "expo-router";
import * as Clipboard from "expo-clipboard";
import { parseIngredientLine } from "@/domain/services/recipeIngredientLine";
import { useRecipeDraft } from "@/state/recipe-draft";
import { useImportRecipeUrl } from "@/ui/hooks/useImportRecipeUrl";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import {
  RecipeImportPresenter,
  type ImportStage,
} from "@/ui/presenters/RecipeImportPresenter";
import { useT } from "@/ui/hooks/useT";

/**
 * <RecipeImportContainer> — Import-from-URL (recipes.jsx `ImportFromURL`,
 * Recipes AI PR3 § E). Metadata/page extraction is ungated; optional AI
 * recovery follows server-side access/usage rules. Online-only, never queued. A successful extraction seeds
 * `useRecipeDraft` and hands off to the create-recipe form
 * (`router.replace`) for review/edit; a 422 (no machine-readable recipe)
 * offers a "Create manually" escape hatch; any other failure offers retry.
 *
 * Implements: specs/milestones (Recipes AI PR3 brief) § E. Import-from-URL
 */
/** A free-text ingredient line as a create-form seed row, amount read off it
 * when it is a clear mass (PER-78); otherwise the whole line, amount unset. */
function toIngredientSeed(line: string) {
  const parsed = parseIngredientLine(line);
  return {
    name: parsed.name,
    quantity: parsed.quantity,
    unit: parsed.unit || null,
  };
}

/** The paste button's errors, held as keys so they follow the language. */
type PasteErrorKey =
  | "fuel:recipeImport.clipboardEmpty"
  | "fuel:recipeImport.badUrl"
  | "fuel:recipeImport.clipboardFailed";

export function RecipeImportContainer() {
  const t = useT();
  const importRecipeUrl = useImportRecipeUrl();
  const setSeed = useRecipeDraft((s) => s.setSeed);

  const [stage, setStage] = useState<ImportStage>("input");
  const [url, setUrl] = useState("");
  const [pasteError, setPasteError] = useState<PasteErrorKey | null>(null);
  const [isPasting, setIsPasting] = useState(false);
  const onUrlChange = useCallback((value: string) => {
    setUrl(value);
    setPasteError(null);
  }, []);
  const onPasteUrl = useCallback(async () => {
    setIsPasting(true);
    setPasteError(null);
    try {
      const text = (await Clipboard.getStringAsync()).trim();
      if (!text) {
        setPasteError("fuel:recipeImport.clipboardEmpty");
        return;
      }
      try {
        const parsed = new URL(text);
        if (!["https:", "http:"].includes(parsed.protocol)) throw new Error();
      } catch {
        setPasteError("fuel:recipeImport.badUrl");
        return;
      }
      setUrl(text);
    } catch {
      setPasteError("fuel:recipeImport.clipboardFailed");
    } finally {
      setIsPasting(false);
    }
  }, []);
  const [pastedTitle, setPastedTitle] = useState("");
  const [pastedIngredients, setPastedIngredients] = useState("");
  const [pastedInstructions, setPastedInstructions] = useState("");

  // Carry attribution into both recovery paths, without keeping an invalid URL.
  const sourceUrl = (() => {
    try {
      const parsed = new URL(url.trim());
      return ["https:", "http:"].includes(parsed.protocol) ? parsed.href : null;
    } catch {
      return null;
    }
  })();
  const onPasteRecipe = useCallback(() => setStage("paste"), []);
  const onReviewPasted = useCallback(() => {
    const ingredients = pastedIngredients
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (!pastedTitle.trim() || ingredients.length === 0) return;
    setSeed({
      title: pastedTitle.trim(),
      servings: null,
      // PER-78 — keep each line's stated amount (see parseIngredientLine).
      ingredients: ingredients.map(toIngredientSeed),
      instructions: pastedInstructions.trim() || null,
      source: "manual",
      sourceUrl,
    });
    router.replace("/(app)/fuel/recipe-create" as never);
  }, [pastedTitle, pastedIngredients, pastedInstructions, sourceUrl, setSeed]);

  const onBack = useCallback(() => router.back(), []);

  const onCreateManually = useCallback(() => {
    setSeed({
      title: "",
      servings: null,
      instructions: null,
      ingredients: [],
      source: "manual",
      sourceUrl,
    });
    router.replace("/(app)/fuel/recipe-create" as never);
  }, [sourceUrl, setSeed]);

  const onRetry = useCallback(() => setStage("input"), []);

  const leaveAfterSave = useLeaveAfterSave();
  const onImport = useCallback(async () => {
    const trimmed = url.trim();
    if (!trimmed) return;
    setStage("importing");
    const result = await importRecipeUrl.mutate(trimmed);
    if (result.status === "ok") {
      const recipe = result.recipe;
      leaveAfterSave(() => {
        setSeed({
          title: recipe.name,
          servings: recipe.servings,
          instructions: recipe.instructions,
          // PER-78 — keep each line's stated amount (see parseIngredientLine).
          ingredients: recipe.ingredients.map(toIngredientSeed),
          source: "import",
          extractionMethod: recipe.extractionMethod,
          nutrition: recipe.nutrition,
          sourceUrl: recipe.sourceUrl,
        });
        router.replace("/(app)/fuel/recipe-create" as never);
      });
      return;
    }
    if (result.status === "no-microdata") {
      setStage("no-microdata");
      return;
    }
    setStage("error");
  }, [url, importRecipeUrl, setSeed, leaveAfterSave]);

  return (
    <RecipeImportPresenter
      stage={stage}
      url={url}
      onUrlChange={onUrlChange}
      onPasteUrl={() => void onPasteUrl()}
      pasteError={pasteError === null ? null : t(pasteError)}
      isPasting={isPasting}
      onImport={() => void onImport()}
      onCreateManually={onCreateManually}
      onRetry={onRetry}
      onBack={onBack}
      onPasteRecipe={onPasteRecipe}
      pastedTitle={pastedTitle}
      pastedIngredients={pastedIngredients}
      pastedInstructions={pastedInstructions}
      onPastedTitleChange={setPastedTitle}
      onPastedIngredientsChange={setPastedIngredients}
      onPastedInstructionsChange={setPastedInstructions}
      onReviewPasted={onReviewPasted}
    />
  );
}
