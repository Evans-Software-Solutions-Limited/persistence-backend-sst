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
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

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
  const t = useT();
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
          <Small>{t("loadingEllipsis")}</Small>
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
    ? t("together:sharing.off")
    : row.allowedSince
      ? t("together:sharing.onSince", { date: shortDate(row.allowedSince) })
      : t("together:sharing.on");

/** Canvas S3: one switch per partner, off until turned on. */
export function PreviousNumbersPresenter(
  p: PageProps & {
    rows: readonly PreviousNumbersPermission[] | null;
    onChange(person: SocialPerson, allowed: boolean): void;
  },
) {
  const t = useT();
  return (
    <Page
      {...p}
      title={t("together:onePhone.numbers.title")}
      lead={t("together:onePhone.numbers.lead")}
      footnote={t("together:onePhone.numbers.footnote")}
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
                accessibilityLabel={t("together:onePhone.numbers.show", {
                  name: full,
                })}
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
  const t = useT();
  return (
    <Page
      {...p}
      title={t("together:onePhone.muted.title")}
      lead={t("together:onePhone.muted.lead")}
      footnote={t("together:onePhone.muted.footnote")}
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
            subtitle={t("together:onePhone.muted.since", {
              date: shortDate(row.mutedSince),
            })}
            trailing={
              <Pressable
                onPress={() => p.onUnmute(row.person)}
                disabled={p.busy}
                accessibilityRole="button"
                accessibilityLabel={t("together:onePhone.muted.unmuteName", {
                  name: full,
                })}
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
                  color="$primaryText"
                >
                  {t("together:onePhone.muted.unmute")}
                </Text>
              </Pressable>
            }
          />
        );
      })}
    </Page>
  );
}
