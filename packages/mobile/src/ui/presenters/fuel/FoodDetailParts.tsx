import { Text, View } from "@tamagui/core";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Utensils } from "lucide-react-native";
import { displayLocale } from "@/shared/utils";
import { useT } from "@/ui/hooks/useT";
import { useMacroColours } from "./FuelLogSummaryPresenter";
import { MealDetailActionsPresenter } from "./MealDetailActionsPresenter";
import { usePalette } from "@/ui/theme/ColourMode";
import { tint } from "@/ui/theme/tint";

/**
 * Pieces of the N13 detail page (PER-177), shared by the saved-meal and
 * recipe pages: the 300px hero (photo, or the knife-and-fork icon — never an
 * emoji, Brad 23 Oct), the 48px kcal total, the Carbs / Fat / Protein strip
 * in the macro colours, an ingredient row, and the pinned bottom bar.
 *
 * No screen glow or opaque root here: the shared `ScreenBackground`
 * (PER-167) draws the one glow behind every screen.
 */

export const HERO_HEIGHT = 300;
/** Space the pinned bar covers, so the last row scrolls clear of it. */
export const PINNED_BAR_SPACE = 110;

export function DetailHero({
  photoUrl,
  eyebrow,
  title,
  testID,
}: {
  photoUrl: string | null;
  eyebrow: string;
  title: string;
  testID: string;
}) {
  const { color, isDark } = usePalette();
  return (
    <View height={HERO_HEIGHT} position="relative" testID={`${testID}-hero`}>
      {photoUrl ? (
        <Image
          source={{ uri: photoUrl }}
          contentFit="cover"
          style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
          accessibilityIgnoresInvertColors
          testID={`${testID}-hero-photo`}
        />
      ) : (
        <LinearGradient
          colors={[color.$surface5, color.$surface2, color.$bg]}
          locations={[0, 0.55, 1]}
          start={{ x: 0.33, y: 0 }}
          end={{ x: 0.67, y: 1 }}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <View testID={`${testID}-hero-icon`}>
            <Utensils size={40} color={color.$text4} strokeWidth={1.75} />
          </View>
        </LinearGradient>
      )}
      <LinearGradient
        colors={[tint(color.$bg, 0), color.$bg]}
        style={{
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          height: 120,
        }}
        pointerEvents="none"
      />
      <View position="absolute" left={20} right={20} bottom={14}>
        {isDark ? null : <WordsFade />}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={11}
          lineHeight={14}
          letterSpacing={2.6}
          textTransform="uppercase"
          color="$text3"
          testID={`${testID}-eyebrow`}
        >
          {eyebrow}
        </Text>
        <Text
          fontFamily="$display"
          fontWeight="800"
          fontSize={34}
          lineHeight={40}
          letterSpacing={-1}
          color="$text"
          marginTop={4}
          testID={`${testID}-name`}
        >
          {title}
        </Text>
      </View>
    </View>
  );
}

export function KcalTotal({
  kcal,
  unitLabel = "kcal",
  testID,
}: {
  kcal: number | null;
  unitLabel?: string;
  testID: string;
}) {
  return (
    <View flexDirection="row" alignItems="baseline" gap={6}>
      <Text
        fontFamily="$mono"
        fontWeight="700"
        fontSize={48}
        lineHeight={52}
        letterSpacing={-2}
        color="$text"
        testID={`${testID}-kcal`}
      >
        {kcal === null
          ? "—"
          : Math.round(kcal).toLocaleString(displayLocale("en-GB"))}
      </Text>
      <Text fontFamily="$mono" fontSize={16} color="$text3">
        {unitLabel}
      </Text>
    </View>
  );
}

/**
 * Each macro's share of the energy from macros (4 / 9 / 4 kcal per gram),
 * whole per cent. Null when there is no energy to share.
 */
export function macroShares(
  carbsG: number | null,
  fatG: number | null,
  proteinG: number | null,
): { carbs: number; fat: number; protein: number } | null {
  const c = (carbsG ?? 0) * 4;
  const f = (fatG ?? 0) * 9;
  const p = (proteinG ?? 0) * 4;
  const total = c + f + p;
  if (total <= 0) return null;
  return {
    carbs: Math.round((c / total) * 100),
    fat: Math.round((f / total) * 100),
    protein: Math.round((p / total) * 100),
  };
}

export function MacroStrip({
  carbsG,
  fatG,
  proteinG,
  testID,
}: {
  carbsG: number | null;
  fatG: number | null;
  proteinG: number | null;
  testID: string;
}) {
  const t = useT();
  const { text } = useMacroColours();
  const shares = macroShares(carbsG, fatG, proteinG);
  const cols = [
    {
      key: "carbs",
      label: t("fuel:food.carbsShort"),
      grams: carbsG,
      hex: text.carbs,
    },
    { key: "fat", label: t("fuel:macro.fat"), grams: fatG, hex: text.fat },
    {
      key: "protein",
      label: t("fuel:macro.protein"),
      grams: proteinG,
      hex: text.protein,
    },
  ] as const;
  return (
    <View
      flexDirection="row"
      marginTop={12}
      paddingVertical={10}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="$border2"
      testID={`${testID}-macros`}
    >
      {cols.map((col, i) => (
        <View
          key={col.key}
          flex={1}
          gap={2}
          paddingLeft={i === 0 ? 0 : 12}
          borderLeftWidth={i === 0 ? 0 : 1}
          borderLeftColor="$hairline"
        >
          <Text
            fontFamily="$mono"
            fontWeight="700"
            fontSize={16}
            lineHeight={20}
            color={col.hex}
            testID={`${testID}-${col.key}`}
          >
            {col.grams === null
              ? "—"
              : t("fuel:unit.grams", { number: Math.round(col.grams) })}
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={10}
            lineHeight={12}
            letterSpacing={1.6}
            textTransform="uppercase"
            color="$text3"
          >
            {shares
              ? t("fuel:food.macroShare", {
                  label: col.label,
                  share: shares[col.key],
                })
              : col.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function SectionEyebrow({ children }: { children: string }) {
  return (
    <Text
      fontFamily="$display"
      fontWeight="600"
      fontSize={11}
      lineHeight={14}
      letterSpacing={2.6}
      textTransform="uppercase"
      color="$text3"
      marginTop={18}
    >
      {children}
    </Text>
  );
}

export function IngredientRow({
  name,
  kcal,
  macros,
  amount,
  testID,
}: {
  name: string;
  /** Rounded kcal, or null when the source has no nutrition. */
  kcal: number | null;
  /** "46g C · 1.2g F · 8.9g P", or null. */
  macros: string | null;
  /** "1 bagel", "36 g", "2 servings". */
  amount: string;
  testID: string;
}) {
  const t = useT();
  return (
    <View
      flexDirection="row"
      alignItems="flex-start"
      gap={12}
      paddingVertical={12}
      borderBottomWidth={1}
      borderBottomColor="$border"
      testID={testID}
    >
      <View flex={1} gap={3}>
        <Text
          fontFamily="$body"
          fontWeight="600"
          fontSize={15}
          lineHeight={20}
          color="$text"
        >
          {name}
          {kcal !== null ? (
            <Text
              fontFamily="$mono"
              fontWeight="500"
              fontSize={13}
              color="$primaryText"
            >
              {` ${t("fuel:unit.kcal", {
                number: kcal.toLocaleString(displayLocale("en-GB")),
              })}`}
            </Text>
          ) : null}
        </Text>
        {macros ? (
          <Text fontFamily="$mono" fontSize={12} color="$text3">
            {macros}
          </Text>
        ) : null}
      </View>
      <Text
        fontFamily="$body"
        fontWeight="500"
        fontSize={14}
        lineHeight={20}
        color="$text2"
      >
        {amount}
      </Text>
    </View>
  );
}

export function PinnedActionBar({
  onAddToPlan,
  onLog,
  bottomInset,
  testID,
}: {
  onAddToPlan: () => void;
  onLog: () => void;
  bottomInset: number;
  testID: string;
}) {
  const { color } = usePalette();
  return (
    <LinearGradient
      colors={[tint(color.$bg, 0), color.$bg, color.$bg]}
      locations={[0, 0.3, 1]}
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingTop: 14,
        paddingHorizontal: 20,
        paddingBottom: Math.max(30, bottomInset + 8),
      }}
      testID={`${testID}-action-bar`}
    >
      <MealDetailActionsPresenter
        onAddToPlan={onAddToPlan}
        onLog={onLog}
        testID={testID}
      />
    </LinearGradient>
  );
}

/** Light's dark words need the photo faded right behind them, however many
 * lines a long name takes, so this grows with the words. */
function WordsFade() {
  const { color } = usePalette();
  const across = { position: "absolute", left: -20, right: -20 } as const;
  return (
    <>
      <LinearGradient
        colors={[tint(color.$bg, 0), tint(color.$bg, 0.92)]}
        style={{ ...across, bottom: "100%", height: 80, marginBottom: 8 }}
        pointerEvents="none"
      />
      <LinearGradient
        colors={[tint(color.$bg, 0.92), color.$bg]}
        style={{ ...across, top: -8, bottom: -14 }}
        pointerEvents="none"
      />
    </>
  );
}
