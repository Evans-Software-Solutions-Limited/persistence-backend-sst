import { Text, View } from "@tamagui/core";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Btn, HeaderBar, IconBtn } from "@/ui/components/foundation";
import { useToneColours } from "@/ui/components/foundation/tones";
import { IconBack, IconHealth } from "@/ui/components/icons";
import { useT } from "@/ui/hooks/useT";
import { StickyActions } from "@/ui/presenters/OnboardingPresenter";

/** Offers to connect health data (PER-242), laid out like the offline plans. */
export function OnboardingHealthPresenter({
  step,
  provider,
  onBack,
  onConnect,
  onNotNow,
}: {
  step: string;
  provider: string;
  onBack: () => void;
  onConnect: () => void;
  onNotNow: () => void;
}) {
  const t = useT();
  const { ember } = useToneColours();
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID="onboarding-health">
      <HeaderBar
        leading={
          <IconBtn
            icon={<IconBack size={18} />}
            tone="ghost"
            onPress={onBack}
            accessibilityLabel={t("back")}
            testID="onboarding-health-back"
          />
        }
      />
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          padding: 24,
        }}
      >
        <View alignItems="center" marginBottom={20}>
          <View
            width={64}
            height={64}
            borderRadius={32}
            backgroundColor={ember.dim}
            alignItems="center"
            justifyContent="center"
          >
            <IconHealth size={32} color={ember.text} />
          </View>
        </View>
        <Text
          textAlign="center"
          color="$primaryText"
          fontSize={11}
          fontWeight="700"
          letterSpacing={1.6}
          textTransform="uppercase"
        >
          {step}
        </Text>
        <Text
          fontFamily="$display"
          fontSize={28}
          fontWeight="800"
          letterSpacing={-1}
          lineHeight={34}
          textAlign="center"
          color="$text"
          marginTop={8}
        >
          {t("account:onboarding.health.title")}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={21}
          textAlign="center"
          color="$text2"
          marginTop={10}
        >
          {t("account:onboarding.health.body", { provider })}
        </Text>
      </ScrollView>
      <StickyActions>
        <Btn
          variant="filled"
          tone="primary"
          size="lg"
          full
          onPress={onConnect}
          testID="onboarding-health-connect"
        >
          {t("account:onboarding.health.connect")}
        </Btn>
        <Btn
          variant="ghost"
          tone="primary"
          size="lg"
          full
          onPress={onNotNow}
          testID="onboarding-health-not-now"
        >
          {t("account:onboarding.health.notNow")}
        </Btn>
      </StickyActions>
    </View>
  );
}
