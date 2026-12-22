import { Text, View } from "@tamagui/core";
import { IconChevronR } from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import { TogetherSwitch } from "../TogetherSwitch";
import { FlatRow, Notice } from "./onePhoneKit";

function Count({ value }: { value: number }) {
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
          On one phone
        </Text>
        <View
          borderWidth={1}
          borderColor="$primary"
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
            color="$primary"
          >
            NEW
          </Text>
        </View>
      </View>
      <FlatRow
        first
        title="Partners can log for me"
        subtitle={
          on === false
            ? "Off. Partners can’t pick you when they train on one phone."
            : "Workouts a training partner logs for you on their phone come to you to save."
        }
        trailing={
          on === null ? (
            <Text fontFamily="$body" fontSize={12} color="$text3">
              …
            </Text>
          ) : (
            <TogetherSwitch
              accessibilityLabel="Partners can log for me"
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
            title="Previous numbers"
            subtitle={`${p.numbersShared} of ${p.partnersCount} ${p.partnersCount === 1 ? "partner" : "partners"} can see them`}
            trailing={<Count value={p.numbersShared} />}
            onPress={p.onPreviousNumbers}
          />
          <FlatRow
            title="Muted"
            subtitle="Their workouts don’t reach you"
            trailing={<Count value={p.mutedCount} />}
            onPress={p.onMuted}
          />
        </>
      )}
      <Notice>{p.notice}</Notice>
    </View>
  );
}
