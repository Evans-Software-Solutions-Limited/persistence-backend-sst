import { Text, View } from "@tamagui/core";
import { Btn } from "@/ui/components/foundation/Btn";
import { useT } from "@/ui/hooks/useT";
export function TogetherAdmissionRecoveryPresenter(p: {
  canContinuePersonally: boolean;
  busy: boolean;
  error: string;
  onContinuePersonally(): void;
  onRetry(): void;
  onBack(): void;
  onDiscard?(): void;
}) {
  const t = useT();
  return (
    <View gap={16}>
      <Text fontFamily="$display" color="$text" fontSize={24}>
        {t("together:recovery.notConnected")}
      </Text>
      <Text fontFamily="$body" color="$text2">
        {p.canContinuePersonally
          ? t("together:recovery.couldNotStart")
          : t("together:recovery.notConfirmed")}
      </Text>
      {!!p.error && (
        <Text
          fontFamily="$body"
          accessibilityLiveRegion="polite"
          color="$errorText"
        >
          {p.error}
        </Text>
      )}
      <Btn
        full
        disabled={p.busy}
        onPress={p.canContinuePersonally ? p.onContinuePersonally : p.onRetry}
      >
        {p.canContinuePersonally
          ? t("together:recovery.alone")
          : t("together:recovery.retry")}
      </Btn>
      {p.onDiscard && (
        <Btn
          full
          variant="ghost"
          tone="error"
          disabled={p.busy}
          onPress={p.onDiscard}
        >
          {t("together:discard")}
        </Btn>
      )}
      <Btn full variant="outline" onPress={p.onBack}>
        {t("together:back.workout")}
      </Btn>
    </View>
  );
}
