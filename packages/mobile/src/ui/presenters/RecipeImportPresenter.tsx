import { ScreenShell } from "@/ui/components/ScreenShell";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { TextInput } from "@/ui/components/foundation/TextInput";
import { Text, View } from "@tamagui/core";
import { Btn, Card } from "@/ui/components/foundation";
import { IconArrowR, IconInfo } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <RecipeImportPresenter> — Import-from-URL (recipes.jsx `ImportFromURL`,
 * simplified). DETERMINISTIC Tier-A scrape — NOT AI-gated ("FROM URL", no AI
 * pill on this actual flow; the prototype's "AI" eyebrow is aspirational).
 * A successful extraction hands off straight to the create-recipe form for
 * review/edit rather than the prototype's separate preview screen — there's
 * nothing AI-estimated here to preview; the form IS the review step.
 *
 * Implements: specs/milestones (Recipes AI PR3 brief) § E. Import-from-URL
 */

export type ImportStage =
  | "input"
  | "importing"
  | "no-microdata"
  | "error"
  | "paste";

export type RecipeImportPresenterProps = {
  stage: ImportStage;
  url: string;
  onUrlChange: (url: string) => void;
  onPasteUrl: () => void;
  pasteError: string | null;
  isPasting: boolean;
  onImport: () => void;
  onCreateManually: () => void;
  onRetry: () => void;
  onBack: () => void;
  onPasteRecipe: () => void;
  pastedTitle: string;
  pastedIngredients: string;
  pastedInstructions: string;
  onPastedTitleChange: (value: string) => void;
  onPastedIngredientsChange: (value: string) => void;
  onPastedInstructionsChange: (value: string) => void;
  onReviewPasted: () => void;
  testID?: string;
};

export function RecipeImportPresenter({
  stage,
  url,
  onUrlChange,
  onPasteUrl,
  pasteError,
  isPasting,
  onImport,
  onCreateManually,
  onRetry,
  onBack,
  onPasteRecipe,
  pastedTitle,
  pastedIngredients,
  pastedInstructions,
  onPastedTitleChange,
  onPastedIngredientsChange,
  onPastedInstructionsChange,
  onReviewPasted,
  testID = "recipe-import-screen",
}: RecipeImportPresenterProps) {
  const { color } = usePalette();
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      bottomInset
      title={t("fuel:recipeImport.title")}
      onBack={onBack}
      backTestID="recipe-import-back"
      testID={testID}
    >
      <KeyboardAwareScroll
        keyboardShouldPersistTaps="handled"
        // PER-68: the pasted-recipe fields stack 120pt multiline boxes down
        // the screen; keep the focused one above the keyboard.
        contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }}
        testID="recipe-import-scroll"
      >
        {stage === "input" ? (
          <>
            <Card pad={14} radius={14}>
              <Text
                fontFamily="$display"
                fontSize={10.5}
                fontWeight="600"
                letterSpacing={1.7}
                textTransform="uppercase"
                color="$text3"
                marginBottom={8}
              >
                {t("fuel:recipeImport.urlLabel")}
              </Text>
              <TextInput
                value={url}
                onChangeText={onUrlChange}
                placeholder={t("fuel:recipeImport.urlPlaceholder")}
                placeholderTextColor={color.$text3}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                style={{
                  backgroundColor: color.$bg,
                  borderWidth: 1,
                  borderColor: color.$border2,
                  borderRadius: 10,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  color: color.$text,
                  fontSize: 12,
                }}
                testID="recipe-import-url-input"
              />
              <Btn
                full
                variant="ghost"
                onPress={onPasteUrl}
                disabled={isPasting}
                testID="recipe-import-paste-url"
              >
                {isPasting
                  ? t("fuel:recipeImport.pasting")
                  : t("fuel:recipeImport.pasteUrl")}
              </Btn>
              {pasteError ? (
                <Text
                  fontFamily="$body"
                  fontSize={12}
                  color="$text2"
                  accessibilityRole="alert"
                  accessibilityLiveRegion="polite"
                  testID="recipe-import-paste-error"
                >
                  {pasteError}
                </Text>
              ) : null}
            </Card>

            <Card pad={14} radius={12}>
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text2"
                lineHeight={19}
              >
                {t("fuel:recipeImport.intro")}
              </Text>
            </Card>

            <View
              flexDirection="row"
              gap={10}
              padding={12}
              backgroundColor="$surface2"
              borderColor="$border"
              borderWidth={1}
              borderRadius={12}
            >
              <IconInfo size={14} color={color.$goldText} />
              <Text
                flex={1}
                fontFamily="$body"
                fontSize={12}
                color="$text3"
                lineHeight={17}
              >
                {t("fuel:recipeImport.editable")}
              </Text>
            </View>

            <Btn
              full
              variant="filled"
              tone="primary"
              size="lg"
              icon={<IconArrowR size={15} />}
              onPress={onImport}
              disabled={url.trim().length === 0}
              testID="recipe-import-submit"
            >
              {url.trim().length > 0
                ? t("fuel:recipeImport.extract")
                : t("fuel:recipeImport.pasteAbove")}
            </Btn>
            <Btn
              full
              variant="ghost"
              onPress={onPasteRecipe}
              testID="recipe-import-paste"
            >
              {t("fuel:recipeImport.pasteInstead")}
            </Btn>
          </>
        ) : stage === "paste" ? (
          <View gap={14} testID="recipe-import-paste-form">
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$text2"
              lineHeight={19}
            >
              {t("fuel:recipeImport.pasteHint")}
            </Text>
            {[
              {
                label: t("fuel:recipeImport.recipeName"),
                value: pastedTitle,
                change: onPastedTitleChange,
                id: "title",
                max: 200,
              },
              {
                label: t("fuel:recipeImport.ingredientsField"),
                value: pastedIngredients,
                change: onPastedIngredientsChange,
                id: "ingredients",
                max: 16000,
              },
              {
                label: t("fuel:recipeImport.method"),
                value: pastedInstructions,
                change: onPastedInstructionsChange,
                id: "instructions",
                max: 20000,
              },
            ].map((field) => (
              <View key={field.id} gap={8}>
                <Text fontFamily="$body" fontSize={13} color="$text2">
                  {field.label}
                </Text>
                <TextInput
                  accessibilityLabel={field.label}
                  value={field.value}
                  onChangeText={field.change}
                  multiline={field.id !== "title"}
                  maxLength={field.max}
                  textAlignVertical="top"
                  style={{
                    color: color.$text,
                    backgroundColor: color.$surface2,
                    borderColor: color.$border2,
                    borderWidth: 1,
                    borderRadius: 10,
                    padding: 14,
                    minHeight: field.id === "title" ? 48 : 120,
                  }}
                  testID={`recipe-paste-${field.id}`}
                />
              </View>
            ))}
            <Btn
              full
              variant="filled"
              tone="primary"
              onPress={onReviewPasted}
              disabled={!pastedTitle.trim() || !pastedIngredients.trim()}
              testID="recipe-paste-review"
            >
              {t("fuel:recipeImport.review")}
            </Btn>
            <Btn full variant="ghost" onPress={onRetry}>
              {t("fuel:recipeImport.backToUrl")}
            </Btn>
          </View>
        ) : stage === "importing" ? (
          <View flex={1} alignItems="center" justifyContent="center" gap={12}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$text"
              testID="recipe-import-loading"
            >
              {t("fuel:recipeImport.extracting")}
            </Text>
            <Text fontFamily="$body" fontSize={12.5} color="$text3">
              {t("fuel:recipeImport.reading")}
            </Text>
          </View>
        ) : stage === "no-microdata" ? (
          <View gap={14} testID="recipe-import-no-microdata">
            <Card pad={14} radius={14}>
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text2"
                lineHeight={19}
              >
                {t("fuel:recipeImport.noRecipe")}
              </Text>
            </Card>
            <Btn
              full
              variant="filled"
              tone="primary"
              onPress={onPasteRecipe}
              testID="recipe-import-paste"
            >
              {t("fuel:recipeImport.pasteText")}
            </Btn>
            <Btn
              full
              variant="ghost"
              onPress={onRetry}
              testID="recipe-import-retry"
            >
              {t("fuel:recipeImport.tryAnother")}
            </Btn>
            <Btn
              full
              variant="ghost"
              size="lg"
              onPress={onCreateManually}
              testID="recipe-import-create-manually"
            >
              {t("fuel:recipeImport.manual")}
            </Btn>
          </View>
        ) : (
          <View gap={14} testID="recipe-import-error">
            <Card pad={14} radius={14}>
              <Text
                fontFamily="$body"
                fontSize={13}
                color="$text2"
                lineHeight={19}
              >
                {t("fuel:recipeImport.accessFailed")}
              </Text>
            </Card>
            <Btn
              full
              variant="filled"
              tone="primary"
              size="lg"
              onPress={onRetry}
              testID="recipe-import-retry"
            >
              {t("retry")}
            </Btn>
            <Btn
              full
              variant="ghost"
              onPress={onPasteRecipe}
              testID="recipe-import-paste"
            >
              {t("fuel:recipeImport.pasteText")}
            </Btn>
            <Btn
              full
              variant="ghost"
              onPress={onCreateManually}
              testID="recipe-import-create-manually"
            >
              {t("fuel:recipeImport.manual")}
            </Btn>
          </View>
        )}
      </KeyboardAwareScroll>
    </ScreenShell>
  );
}
