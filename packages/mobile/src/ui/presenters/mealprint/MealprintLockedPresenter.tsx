import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation";
import { IconCheck, IconCrown } from "@/ui/components/icons";
import { MealprintPage, MealprintTitle } from "./MealprintChrome";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

/**
 * <MealprintLockedPresenter> — canvas N26 (PER-134): the full-page locked
 * Mealprint for anyone without Premium+. No taster and no price; gold only
 * on the Premium+ pill. The canvas's old "Core" label is gone (the tiers are
 * Free, Premium and Premium+). Pure.
 */

export type MealprintLockedProps = {
  onBack: () => void;
  onUpgrade: () => void;
  testID?: string;
};

const BENEFITS = [
  ["fuel:mealprintLocked.oneTitle", "fuel:mealprintLocked.oneSub"],
  ["fuel:mealprintLocked.dayTitle", "fuel:mealprintLocked.daySub"],
  ["fuel:mealprintLocked.shopTitle", "fuel:mealprintLocked.shopSub"],
  ["fuel:mealprintLocked.prefsTitle", "fuel:safety.dietAllergensFoods"],
] as const;

export function MealprintLockedPresenter({
  onBack,
  onUpgrade,
  testID = "mealprint-locked",
}: MealprintLockedProps) {
  const { color, wash } = usePalette();
  const pillBg = wash("gold", 0.12);
  const t = useT();
  return (
    <MealprintPage
      testID={testID}
      title={t("fuel:mealprint.name")}
      onBack={onBack}
      backTestID={`${testID}-back`}
      footer={
        <>
          <Btn
            variant="filled"
            tone="primary"
            size="lg"
            full
            onPress={onUpgrade}
            testID={`${testID}-upgrade`}
          >
            {t("fuel:mealprintEntry.seePremium")}
          </Btn>
          <Btn
            variant="ghost"
            tone="primary"
            size="lg"
            full
            onPress={onBack}
            testID={`${testID}-not-now`}
          >
            {t("fuel:mealprintLocked.notNow")}
          </Btn>
        </>
      }
    >
      <View
        marginTop={60}
        alignSelf="flex-start"
        flexDirection="row"
        alignItems="center"
        gap={5}
        height={22}
        paddingHorizontal={9}
        borderRadius={9999}
        backgroundColor={pillBg}
        testID={`${testID}-pill`}
      >
        <IconCrown size={12} color={color.$goldText} />
        <Text
          fontFamily="$body"
          fontSize={10}
          fontWeight="700"
          letterSpacing={1.4}
          textTransform="uppercase"
          color="$goldText"
        >
          {t("fuel:mealprint.premiumPlus")}
        </Text>
      </View>
      <MealprintTitle size={38} marginTop={16}>
        {t("fuel:mealprintLocked.headline")}
      </MealprintTitle>
      <Text
        marginTop={12}
        fontFamily="$body"
        fontSize={14}
        lineHeight={20}
        color="$text2"
      >
        {t("fuel:mealprintLocked.body")}
      </Text>
      <View marginTop={30} borderTopWidth={1} borderColor="$border">
        {BENEFITS.map(([title, sub]) => (
          <View
            key={title}
            flexDirection="row"
            alignItems="center"
            gap={12}
            paddingVertical={16}
            borderBottomWidth={1}
            borderColor="$border"
          >
            <IconCheck size={18} color={color.$primaryText} />
            <View flex={1} gap={2}>
              <Text
                fontFamily="$body"
                fontSize={15}
                fontWeight="500"
                color="$text"
              >
                {t(title)}
              </Text>
              <Text fontFamily="$body" fontSize={12} color="$text3">
                {t(sub)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    </MealprintPage>
  );
}
