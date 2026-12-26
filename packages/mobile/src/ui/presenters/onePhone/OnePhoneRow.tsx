import { Text, View } from "@tamagui/core";
import { IconPhone } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import {
  TogetherAthleteAvatar,
  type TogetherAvatarTone,
} from "../TogetherAthleteAvatar";
import { TogetherPill } from "../TogetherPill";
import { useT } from "@/ui/hooks/useT";

/** The Together strip on one phone (canvas A8): whose sets, and who is here. */
export function OnePhoneRow(p: {
  people: readonly {
    userId: string;
    name: string;
    avatarUrl: string | null;
    tone: TogetherAvatarTone;
    own: boolean;
  }[];
  selectedId: string;
  onSelect(userId: string): void;
  onPartners(): void;
}) {
  const { color } = usePalette();
  const t = useT();
  return (
    <View paddingHorizontal={16} testID="one-phone-row">
      <View
        minHeight={44}
        flexDirection="row"
        alignItems="center"
        gap={10}
        paddingVertical={8}
        paddingHorizontal={10}
        borderRadius={14}
        borderWidth={1}
        borderColor="$border"
        backgroundColor="$surface"
      >
        <View
          flexDirection="row"
          gap={6}
          accessibilityRole="tablist"
          accessibilityLabel={t("together:onePhone.row.whose")}
        >
          {p.people.map((person) => (
            <TogetherAthleteAvatar
              key={person.userId}
              name={person.name}
              avatarUrl={person.avatarUrl}
              tone={person.tone}
              selected={person.userId === p.selectedId}
              accessibilityRole="tab"
              accessibilityLabel={
                person.own
                  ? t("together:onePhone.row.mine")
                  : t("together:onePhone.row.show", { name: person.name })
              }
              onPress={() => p.onSelect(person.userId)}
            />
          ))}
        </View>
        <View flex={1} flexDirection="row" alignItems="center" gap={6}>
          <IconPhone size={14} color={color.$text2} strokeWidth={1.75} />
          <Text
            flex={1}
            color="$text2"
            fontFamily="$body"
            fontSize={12}
            lineHeight={16}
            numberOfLines={2}
          >
            {t("together:onePhone.row.people", { number: p.people.length })}
          </Text>
        </View>
        <TogetherPill onPress={p.onPartners}>
          {t("together:onePhone.row.partners")}
        </TogetherPill>
      </View>
    </View>
  );
}
