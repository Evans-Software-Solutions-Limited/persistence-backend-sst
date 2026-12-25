import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { Pressable } from "react-native";
import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { RefreshCw, Utensils } from "lucide-react-native";
import {
  IconChevronR,
  IconSettings,
  IconSparkles,
} from "@/ui/components/icons";
import {
  AiCaveats,
  MacroChips,
  MealprintPage,
  fmtKcal,
} from "./MealprintChrome";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";
import { useMacroColours } from "../fuel/FuelLogSummaryPresenter";

/**
 * <MealprintIdeasPresenter> — canvas N17 "Ideas" (PER-134): a list, not
 * cards. Each idea shows its name, the AI's reason, kcal, P/C/F chips and
 * "Review and log". The label-check copy (and the halal/kosher caveat when
 * it applies) sits under the list. "Show me something else" asks again.
 * Pure.
 */

export type MealprintIdeaVM = {
  name: string;
  /** Untrusted model prose: plain text only. */
  reason: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
};

export type MealprintIdeasProps = {
  ideas: readonly MealprintIdeaVM[];
  /** What's left today, when the server sent it. */
  left: { kcal: number; proteinG: number; carbsG: number; fatG: number } | null;
  /** "kcal left today", or "kcal left that day" on another day. */
  leftLabel: string;
  dietaryPatterns: readonly string[];
  serverPartialEnforcementOnly: boolean;
  onBack: () => void;
  onPreferences: () => void;
  onSelect: (index: number) => void;
  onMore: () => void;
  moreDisabled: boolean;
  /** E.g. the search has reached its replacement limit. */
  notice: string | null;
  testID?: string;
};

export function MealprintIdeasPresenter({
  ideas,
  left,
  leftLabel,
  dietaryPatterns,
  serverPartialEnforcementOnly,
  onBack,
  onPreferences,
  onSelect,
  onMore,
  moreDisabled,
  notice,
  testID = "mealprint-ideas",
}: MealprintIdeasProps) {
  const { text: macroText } = useMacroColours();
  const { color } = usePalette();
  const t = useT();
  return (
    <MealprintPage
      testID={testID}
      title={t("fuel:mealprintIdeas.title", { count: ideas.length })}
      onBack={onBack}
      backTestID={`${testID}-back`}
      action={
        <HeaderIconButton
          icon={IconSettings}
          label={t("fuel:mealprintHome.foodPreferences")}
          onPress={onPreferences}
          testID={`${testID}-preferences`}
        />
      }
      footer={
        <>
          {notice ? (
            <Text
              fontFamily="$body"
              fontSize={13}
              color="$warningText"
              textAlign="center"
              testID={`${testID}-notice`}
            >
              {notice}
            </Text>
          ) : null}
          <Btn
            variant="outline"
            tone="primary"
            size="lg"
            full
            icon={<RefreshCw size={16} color={color.$text} />}
            disabled={moreDisabled}
            onPress={onMore}
            testID={`${testID}-more`}
          >
            {t("fuel:mealprintIdeas.somethingElse")}
          </Btn>
        </>
      }
    >
      {left ? (
        <View
          flexDirection="row"
          alignItems="baseline"
          gap={8}
          testID={`${testID}-left`}
        >
          <Text
            fontFamily="$mono"
            fontSize={26}
            fontWeight="700"
            letterSpacing={-1}
            color="$text"
          >
            {fmtKcal(left.kcal)}
          </Text>
          <Text fontFamily="$body" fontSize={13} color="$text3">
            {leftLabel}
          </Text>
          <Text fontFamily="$mono" fontSize={12} marginLeft="auto">
            <Text color={macroText.protein}>
              {t("fuel:mealprint.chip.protein", {
                number: Math.round(left.proteinG),
              })}
            </Text>
            <Text color="$text3"> · </Text>
            <Text color={macroText.carbs}>
              {t("fuel:mealprint.chip.carbs", {
                number: Math.round(left.carbsG),
              })}
            </Text>
            <Text color="$text3"> · </Text>
            <Text color={macroText.fat}>
              {t("fuel:mealprint.chip.fat", { number: Math.round(left.fatG) })}
            </Text>
          </Text>
        </View>
      ) : null}
      <View marginTop={8} borderTopWidth={1} borderColor="$border2">
        {ideas.map((idea, i) => (
          <Pressable
            key={`${idea.name}-${i}`}
            onPress={() => onSelect(i)}
            accessibilityRole="button"
            accessibilityLabel={t("fuel:mealprintIdeas.ideaSpoken", {
              name: idea.name,
              kcal: Math.round(idea.kcal),
            })}
            testID={`${testID}-idea-${i}`}
          >
            <View
              gap={8}
              paddingVertical={14}
              borderBottomWidth={1}
              borderColor="$border2"
            >
              <View flexDirection="row" gap={14} alignItems="flex-start">
                <View
                  width={56}
                  height={56}
                  borderRadius={14}
                  backgroundColor="$surface2"
                  alignItems="center"
                  justifyContent="center"
                >
                  <Utensils size={22} color={color.$text4} />
                </View>
                <View flex={1} gap={4}>
                  <Text
                    fontFamily="$body"
                    fontSize={16}
                    lineHeight={21}
                    fontWeight="700"
                    color="$text"
                  >
                    {idea.name}
                  </Text>
                  <View flexDirection="row" gap={6}>
                    <IconSparkles size={13} color={color.$text3} />
                    <Text
                      flex={1}
                      fontFamily="$body"
                      fontSize={12.5}
                      lineHeight={17}
                      color="$text2"
                    >
                      {idea.reason}
                    </Text>
                  </View>
                </View>
                <View alignItems="flex-end">
                  <Text
                    fontFamily="$mono"
                    fontSize={20}
                    lineHeight={24}
                    fontWeight="700"
                    color="$text"
                  >
                    {fmtKcal(idea.kcal)}
                  </Text>
                  <Text
                    fontFamily="$body"
                    fontSize={10}
                    letterSpacing={1.2}
                    textTransform="uppercase"
                    color="$text3"
                  >
                    {t("fuel:mealprint.kcal")}
                  </Text>
                </View>
              </View>
              <View flexDirection="row" alignItems="center" paddingLeft={70}>
                <MacroChips
                  proteinG={idea.proteinG}
                  carbsG={idea.carbsG}
                  fatG={idea.fatG}
                />
                <View
                  marginLeft="auto"
                  flexDirection="row"
                  alignItems="center"
                  gap={2}
                >
                  <Text
                    fontFamily="$body"
                    fontSize={13}
                    fontWeight="600"
                    color="$primaryText"
                  >
                    {t("fuel:mealprintReview.title")}
                  </Text>
                  <IconChevronR size={14} color={color.$primaryText} />
                </View>
              </View>
            </View>
          </Pressable>
        ))}
      </View>
      <AiCaveats
        dietaryPatterns={dietaryPatterns}
        serverPartialEnforcementOnly={serverPartialEnforcementOnly}
        testID={`${testID}-caveat`}
      />
    </MealprintPage>
  );
}
