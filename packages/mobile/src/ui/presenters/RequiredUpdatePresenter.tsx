import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { Card } from "@/ui/components/foundation/Card";
import { useT } from "@/ui/hooks/useT";
export function RequiredUpdatePresenter(p: {
  minimum: string;
  storeAvailable: boolean;
  busy: boolean;
  error: string;
  onUpdate(): void;
  onRetry(): void;
}) {
  const t = useT();
  return (
    <View
      flex={1}
      backgroundColor="$bg"
      padding={24}
      justifyContent="center"
      gap={20}
      testID="required-app-update"
    >
      <Text
        fontFamily="$display"
        fontSize={28}
        color="$text"
        accessibilityRole="header"
      >
        {t("account:update.title")}
      </Text>
      <Card pad={20} style={{ gap: 12 }}>
        <Text fontFamily="$body" color="$text">
          {t("account:update.body", { version: p.minimum })}
        </Text>
        <Text fontFamily="$body" color="$text2">
          {t("account:update.saved")}
        </Text>
        {!p.storeAvailable && (
          <Text color="$text2">{t("account:update.testing")}</Text>
        )}
      </Card>
      {p.error && (
        <Text accessibilityRole="alert" color="$error">
          {p.error}
        </Text>
      )}
      {p.storeAvailable && (
        <Btn full disabled={p.busy} onPress={p.onUpdate}>
          {t("account:update.action")}
        </Btn>
      )}
      <Btn full variant="outline" disabled={p.busy} onPress={p.onRetry}>
        {t("account:update.checkAgain")}
      </Btn>
    </View>
  );
}
