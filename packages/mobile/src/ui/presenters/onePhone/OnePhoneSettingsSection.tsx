import { Text, View } from "@tamagui/core";
import { IconChevronR } from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import { TogetherSwitch } from "../TogetherSwitch";
import { FlatRow, Notice } from "./onePhoneKit";
import { useT } from "@/ui/hooks/useT";

function Count({ value }: { value: number }) {
  const { color } = usePalette();
  return (
    <View flexDirection="row" alignItems="center" gap={12}>
      <Text fontFamily="$mono" fontWeight="600" fontSize={12} color="$text3">
        {String(value)}
      </Text>
      <IconChevronR size={16} color={color.$text3} />
    </View>
  );
}

/** Canvas S1 and S2: "On one phone" in Together settings. */
export function OnePhoneSettingsSection(p: {
  /** null while loading, or when it couldn't be read. */
  partnersCanLogForMe: boolean | null;
  numbersShared: number;
  partnersCount: number;
  mutedCount: number;
  busy: boolean;
  notice?: string;
  onPartnersCanLog(value: boolean): void;
  onPreviousNumbers(): void;
  onMuted(): void;
}) {
  const t = useT();
  const on = p.partnersCanLogForMe;
  return (
    <View testID="one-phone-settings">
      <View flexDirection="row" alignItems="center" gap={10}>
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={10.5}
          lineHeight={14}
          letterSpacing={1.7}
          textTransform="uppercase"
          color="$text"
          accessibilityRole="header"
        >
          {t("together:onePhone.settings.title")}
        </Text>
        <View
          borderWidth={1}
          borderColor="$primaryLine"
          borderRadius={5}
          paddingHorizontal={6}
          paddingVertical={3}
        >
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={9.5}
            lineHeight={12}
            letterSpacing={0.5}
            color="$primaryText"
          >
            {t("together:onePhone.settings.new")}
          </Text>
        </View>
      </View>
      <FlatRow
        first
        title={t("together:onePhone.settings.allow")}
        subtitle={
          on === false
            ? t("together:onePhone.settings.allowOff")
            : t("together:onePhone.settings.allowOn")
        }
        trailing={
          on === null ? (
            <Text fontFamily="$body" fontSize={12} color="$text3">
              …
            </Text>
          ) : (
            <TogetherSwitch
              accessibilityLabel={t("together:onePhone.settings.allow")}
              value={on}
              disabled={p.busy}
              onValueChange={p.onPartnersCanLog}
            />
          )
        }
      />
      {on === true && (
        <>
          <FlatRow
            title={t("together:onePhone.numbers.title")}
            subtitle={t("together:onePhone.settings.canSee", {
              count: p.partnersCount,
              number: p.numbersShared,
            })}
            trailing={<Count value={p.numbersShared} />}
            onPress={p.onPreviousNumbers}
          />
          <FlatRow
            title={t("together:onePhone.muted.title")}
            subtitle={t("together:onePhone.settings.mutedDetail")}
            trailing={<Count value={p.mutedCount} />}
            onPress={p.onMuted}
          />
        </>
      )}
      <Notice>{p.notice}</Notice>
    </View>
  );
}
