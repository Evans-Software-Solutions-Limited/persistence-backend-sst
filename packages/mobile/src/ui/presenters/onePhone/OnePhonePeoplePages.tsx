import type { ReactNode } from "react";
import { Pressable, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type {
  OnePhoneSettings,
  PreviousNumbersPermission,
} from "@/domain/ports/onePhone.port";
import type { SocialPerson } from "@/domain/ports/togetherSocial.port";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { TogetherAthleteAvatar } from "../TogetherAthleteAvatar";
import { TogetherSwitch } from "../TogetherSwitch";
import { FlatRow, Lead, Notice, Small } from "./onePhoneKit";
import { personNames, shortDate } from "./onePhoneCopy";

interface PageProps {
  busy: boolean;
  notice?: string;
  onBack(): void;
}

function Page(
  p: PageProps & {
    title: string;
    lead: string;
    footnote: string;
    loading: boolean;
    children: ReactNode;
    testID: string;
  },
) {
  const insets = useSafeAreaInsets();
  return (
    <ScreenShell
      template="pushed"
      title={p.title}
      onBack={p.onBack}
      testID={p.testID}
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 8,
          paddingBottom: insets.bottom + 30,
          gap: 14,
        }}
      >
        <Lead>{p.lead}</Lead>
        {p.loading && !p.notice ? (
          <Small>Loading…</Small>
        ) : (
          <View>{p.children}</View>
        )}
        <Small>{p.footnote}</Small>
        <Notice>{p.notice}</Notice>
      </ScrollView>
    </ScreenShell>
  );
}
const face = (person: SocialPerson) => (
  <TogetherAthleteAvatar
    name={personNames(person.displayName).full}
    avatarUrl={person.avatarUrl}
    size={36}
    tone="neutral"
  />
);
export const numbersSince = (row: PreviousNumbersPermission) =>
  !row.allowed
    ? "Off"
    : row.allowedSince
      ? `On since ${shortDate(row.allowedSince)}`
      : "On";

/** Canvas S3: one switch per partner, off until turned on. */
export function PreviousNumbersPresenter(
  p: PageProps & {
    rows: readonly PreviousNumbersPermission[] | null;
    onChange(person: SocialPerson, allowed: boolean): void;
  },
) {
  return (
    <Page
      {...p}
      title="Previous numbers"
      lead="When a partner logs for you on one phone, they see your last sets for each exercise in that workout. Nothing else from your history."
      footnote="Removing or blocking a partner turns this off for them."
      loading={p.rows === null}
      testID="one-phone-previous-numbers"
    >
      {p.rows?.map((row, i) => {
        const { full } = personNames(row.person.displayName);
        return (
          <FlatRow
            key={row.person.userId}
            first={i === 0}
            leading={face(row.person)}
            title={full}
            subtitle={numbersSince(row)}
            trailing={
              <TogetherSwitch
                accessibilityLabel={`Show ${full} my previous numbers`}
                value={row.allowed}
                disabled={p.busy}
                onValueChange={(value) => p.onChange(row.person, value)}
              />
            }
          />
        );
      })}
    </Page>
  );
}

/** Canvas S4. */
export function MutedPartnersPresenter(
  p: PageProps & {
    rows: OnePhoneSettings["muted"] | null;
    onUnmute(person: SocialPerson): void;
  },
) {
  return (
    <Page
      {...p}
      title="Muted"
      lead="Muted partners can’t log a workout for you on their phone. They’re still your training partner, and they aren’t told."
      footnote="Mute someone from their row in Training partners."
      loading={p.rows === null}
      testID="one-phone-muted"
    >
      {p.rows?.map((row, i) => {
        const { full } = personNames(row.person.displayName);
        return (
          <FlatRow
            key={row.person.userId}
            first={i === 0}
            leading={face(row.person)}
            title={full}
            subtitle={`Muted ${shortDate(row.mutedSince)}`}
            trailing={
              <Pressable
                onPress={() => p.onUnmute(row.person)}
                disabled={p.busy}
                accessibilityRole="button"
                accessibilityLabel={`Unmute ${full}`}
                accessibilityState={{ disabled: p.busy }}
                hitSlop={13}
                style={({ pressed }) => ({
                  opacity: pressed || p.busy ? 0.5 : 1,
                })}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={14}
                  lineHeight={18}
                  color="$primary"
                >
                  Unmute
                </Text>
              </Pressable>
            }
          />
        );
      })}
    </Page>
  );
}
