import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { Utensils } from "lucide-react-native";
import { IconChevronL, IconEdit } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import { MACRO_HEX } from "./FuelLogSummaryPresenter";
import { MealDetailActionsPresenter } from "./MealDetailActionsPresenter";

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

/** The page colour, for the hero and bottom-bar fades (gradient stops). */
const BG = color.$bg;

export function DetailBackButton({
  onPress,
  top,
  testID,
}: {
  onPress: () => void;
  top: number;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => ({
        position: "absolute",
        top,
        left: 16,
        zIndex: 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        backgroundColor="rgba(255,255,255,0.06)"
        borderWidth={1}
        borderColor="rgba(255,255,255,0.08)"
        alignItems="center"
        justifyContent="center"
      >
        <IconChevronL size={20} color="#F4F4F8" strokeWidth={1.75} />
      </View>
    </Pressable>
  );
}

/**
 * Edit, opposite the back button: the same 44px glass circle, top right.
 * Shown on the recipe and saved-meal pages once their contents are loaded.
 */
export function DetailEditButton({
  onPress,
  top,
  label,
  testID,
}: {
  onPress: () => void;
  top: number;
  /** "Edit recipe" / "Edit meal". */
  label: string;
  testID: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => ({
        position: "absolute",
        top,
        right: 16,
        zIndex: 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        backgroundColor="rgba(255,255,255,0.06)"
        borderWidth={1}
        borderColor="rgba(255,255,255,0.08)"
        alignItems="center"
        justifyContent="center"
      >
        <IconEdit size={18} color="#F4F4F8" strokeWidth={1.75} />
      </View>
    </Pressable>
  );
}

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
          colors={["#3A4055", "#1A1D29", BG]}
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
            <Utensils size={40} color="#5C5C68" strokeWidth={1.75} />
          </View>
        </LinearGradient>
      )}
      <LinearGradient
        colors={["rgba(10,11,18,0)", BG]}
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
        {kcal === null ? "—" : Math.round(kcal).toLocaleString("en-GB")}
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
  const shares = macroShares(carbsG, fatG, proteinG);
  const cols = [
    { key: "carbs", label: "Carbs", grams: carbsG, hex: MACRO_HEX.carbs },
    { key: "fat", label: "Fat", grams: fatG, hex: MACRO_HEX.fat },
    {
      key: "protein",
      label: "Protein",
      grams: proteinG,
      hex: MACRO_HEX.protein,
    },
  ] as const;
  return (
    <View
      flexDirection="row"
      marginTop={12}
      paddingVertical={10}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="rgba(255,255,255,0.10)"
      testID={`${testID}-macros`}
    >
      {cols.map((col, i) => (
        <View
          key={col.key}
          flex={1}
          gap={2}
          paddingLeft={i === 0 ? 0 : 12}
          borderLeftWidth={i === 0 ? 0 : 1}
          borderLeftColor="rgba(255,255,255,0.08)"
        >
          <Text
            fontFamily="$mono"
            fontWeight="700"
            fontSize={16}
            lineHeight={20}
            color={col.hex}
            testID={`${testID}-${col.key}`}
          >
            {col.grams === null ? "—" : `${Math.round(col.grams)}g`}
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
            {shares ? `${col.label} · ${shares[col.key]}%` : col.label}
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
  return (
    <View
      flexDirection="row"
      alignItems="flex-start"
      gap={12}
      paddingVertical={12}
      borderBottomWidth={1}
      borderBottomColor="rgba(255,255,255,0.06)"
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
              color={MACRO_HEX.carbs}
            >
              {` ${kcal.toLocaleString("en-GB")} kcal`}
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
  return (
    <LinearGradient
      colors={["rgba(10,11,18,0)", BG, BG]}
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
