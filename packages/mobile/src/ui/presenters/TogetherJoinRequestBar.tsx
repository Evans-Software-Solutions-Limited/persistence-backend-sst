import { Text, View } from "@tamagui/core";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { TogetherPill } from "./TogetherPill";
import { useT } from "@/ui/hooks/useT";

/** Canvas row 1b: a non-partner's request as a Let in / No bar under the strip. */
export function TogetherJoinRequestBar(p: {
  name: string;
  avatarUrl?: string | null;
  busy?: boolean;
  onAdmit(): void;
  onDeny(): void;
}) {
  const t = useT();
  return (
    <View paddingHorizontal={16} paddingTop={8}>
      <View
        flexDirection="row"
        alignItems="center"
        gap={10}
        paddingVertical={10}
        paddingLeft={12}
        paddingRight={10}
        borderRadius={12}
        borderWidth={1}
        borderColor="$info"
        backgroundColor="rgba(96,165,250,0.12)"
        accessibilityRole="alert"
        testID="together-join-request"
      >
        <TogetherAthleteAvatar
          name={p.name}
          avatarUrl={p.avatarUrl}
          size={28}
          tone="info"
        />
        <View flex={1} gap={2}>
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={13}
            lineHeight={18}
            color="$text"
          >
            {t("together:request.wants", { name: p.name })}
          </Text>
          <Text fontFamily="$body" fontSize={12} lineHeight={17} color="$text3">
            {t("together:request.notPartner")}
          </Text>
        </View>
        <TogetherPill onPress={p.onDeny} disabled={p.busy}>
          {t("together:request.no")}
        </TogetherPill>
        <TogetherPill tone="primary" onPress={p.onAdmit} disabled={p.busy}>
          {t("together:request.letIn")}
        </TogetherPill>
      </View>
    </View>
  );
}
