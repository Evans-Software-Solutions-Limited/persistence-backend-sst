import { ScreenShell } from "@/ui/components/ScreenShell";
import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";

import {
  IconApple,
  IconClock,
  IconDumbbell,
  IconLock,
  IconMessage,
  IconNote,
  IconRepeat,
  IconUserPlus,
} from "@/ui/components/icons";
import type { SetupSection } from "@/domain/models/coachClientProfiles";
import {
  CLIENT_TABS,
  CLIENT_TAB_LABELS,
} from "@/ui/presenters/coachForms/ClientTabStrip";
import { ListRow, Note } from "@/ui/presenters/coachForms/kit";
import { ErrorLine, GhostButton, PrimaryButton, UpdatedElsewhere } from "./kit";
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

/**
 * C11i — the invited client. It looks like their client page, but only
 * Overview is open: the other tabs show a lock until they accept (Brad,
 * 18 Nov). Overview is what's ready (tap a row to change it, same pages as
 * C11l–r); Resend invite, Copy link, Cancel invite. PER-194: as the canvas
 * draws it, no private-notes row and no "+ Add to the set-up" under the
 * rows (notes stay on the name tap); with nothing set up, the add link is
 * the empty state's way in. Row icons and the clock on the pill follow C11i.
 */
export type InvitedRow = { section: SetupSection; title: string; sub: string };

export type InvitedClientPresenterProps = {
  name: string;
  initials: string;
  goal: string | null;
  clientFirst: string;
  rows: readonly InvitedRow[];
  canAddMore: boolean;
  inviteLine: string;
  cancelled: boolean;
  offline: boolean;
  busy: boolean;
  error: string | null;
  linkCopied: boolean;
  conflict: boolean;
  isRefreshing: boolean;
  onRefresh: () => void;
  onBack: () => void;
  onOpen: (section: SetupSection) => void;
  onAddMore: () => void;
  onEditDetails: () => void;
  onResend: () => void;
  onCopyLink: () => void;
  onCancelInvite: () => void;
  onDismissConflict: () => void;
  declaration: ReactNode;
};

const useIcons = themed(
  ({ color }): Partial<Record<SetupSection, ReactNode>> => ({
    starter_form: <IconUserPlus size={18} color={color.$accentTrainerText} />,
    repeating_form: <IconRepeat size={18} color={color.$accentTrainerText} />,
    programme: <IconDumbbell size={18} color={color.$accentTrainerText} />,
    nutrition_target: <IconApple size={18} color={color.$accentTrainerText} />,
    meal_plan: <IconApple size={18} color={color.$accentTrainerText} />,
    resource: <IconNote size={18} color={color.$accentTrainerText} />,
    welcome_message: <IconMessage size={18} color={color.$accentTrainerText} />,
  }),
);

function LockedTabs() {
  const { color } = usePalette();
  const t = useT();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{
        gap: 2,
        borderBottomWidth: 1,
        borderBottomColor: color.$hairline,
        flexGrow: 1,
      }}
      accessibilityRole="tablist"
      testID="invited-tabs"
    >
      {CLIENT_TABS.map((tab) => {
        const open = tab === "overview";
        return (
          <View
            key={tab}
            height={36}
            paddingHorizontal={8}
            flexDirection="row"
            alignItems="center"
            gap={4}
            borderBottomWidth={2}
            borderBottomColor={open ? "$accentTrainerLine" : "transparent"}
            accessibilityRole="tab"
            accessibilityState={{ selected: open, disabled: !open }}
            accessibilityLabel={
              open
                ? CLIENT_TAB_LABELS[tab]
                : t("coach:invited.locked", { tab: CLIENT_TAB_LABELS[tab] })
            }
            testID={`invited-tab-${tab}`}
          >
            {open ? null : <IconLock size={12} color={color.$text4} />}
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color={open ? "$text" : "$text4"}
            >
              {CLIENT_TAB_LABELS[tab]}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

export function InvitedClientPresenter(p: InvitedClientPresenterProps) {
  const icons = useIcons();
  const { color, line, pick, wash } = usePalette();
  const t = useT();
  return (
    <ScreenShell
      template="pushed"
      title={t("coach:calendar.client")}
      onBack={p.onBack}
      backLabel={t("coach:clients.back")}
      backTestID="invited-back"
      testID="invited-client"
    >
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingTop: 12,
          paddingBottom: 120,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <View flexDirection="row" gap={12} alignItems="center">
          <View
            width={40}
            height={40}
            borderRadius={9999}
            backgroundColor={pick(
              "rgba(244,114,182,0.14)",
              wash("primary", 0.14),
            )}
            alignItems="center"
            justifyContent="center"
            accessibilityElementsHidden
          >
            <Text
              fontFamily="$body"
              fontWeight="700"
              fontSize={13}
              color={pick("#F9A8D4", color.$primaryText)}
            >
              {p.initials}
            </Text>
          </View>
          <Pressable
            onPress={p.onEditDetails}
            accessibilityRole="button"
            accessibilityLabel={t("coach:invited.editDetails", {
              name: p.name,
            })}
            style={{ flex: 1 }}
            testID="invited-details"
          >
            <Text
              fontFamily="$body"
              fontWeight="800"
              fontSize={19}
              lineHeight={24}
              color="$text"
            >
              {p.name}
            </Text>
            {p.goal ? (
              <Text fontFamily="$body" fontSize={12} color="$text3">
                {p.goal}
              </Text>
            ) : null}
          </Pressable>
          <View
            height={22}
            paddingHorizontal={8}
            borderRadius={9999}
            backgroundColor={line(0.06)}
            flexDirection="row"
            alignItems="center"
            gap={4}
            testID="invited-pill"
          >
            <IconClock size={12} color={color.$text2} />
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={11}
              color="$text2"
            >
              {p.cancelled
                ? t("coach:invited.cancelled")
                : t("coach:invited.invited")}
            </Text>
          </View>
        </View>
        <View marginTop={10}>
          <LockedTabs />
        </View>
        {p.conflict ? (
          <UpdatedElsewhere
            onDismiss={p.onDismissConflict}
            testID="invited-conflict"
          />
        ) : null}
        {p.offline ? (
          <Note testID="invited-offline">{t("coach:invited.offline")}</Note>
        ) : null}
        <View flexDirection="row" gap={8} marginTop={12}>
          <View flex={1}>
            <PrimaryButton
              label={
                p.cancelled
                  ? t("coach:invited.sendNew")
                  : t("coach:invited.resend")
              }
              onPress={p.onResend}
              disabled={p.busy || p.offline}
              testID="invited-resend"
            />
          </View>
          <GhostButton
            label={
              p.linkCopied
                ? t("coach:invite.copied")
                : t("coach:invited.copyLink")
            }
            onPress={p.onCopyLink}
            disabled={p.busy || p.offline || p.cancelled}
            height={52}
            full
            testID="invited-copy-link"
          />
        </View>
        <Text
          fontFamily="$body"
          fontSize={12}
          color="$text3"
          marginTop={6}
          testID="invited-invite-line"
        >
          {p.inviteLine}
        </Text>
        {p.error ? (
          <ErrorLine testID="invited-error">{p.error}</ErrorLine>
        ) : null}
        <View
          flexDirection="row"
          alignItems="center"
          marginTop={12}
          paddingTop={12}
          borderTopWidth={1}
          borderTopColor="$border2"
        >
          <Text
            flex={1}
            fontFamily="$body"
            fontWeight="600"
            fontSize={14.5}
            color="$text"
          >
            {t("coach:invited.ready", { name: p.clientFirst })}
          </Text>
        </View>
        {p.rows.length === 0 ? (
          <Text
            fontFamily="$body"
            fontSize={13}
            color="$text3"
            marginTop={8}
            testID="invited-empty"
          >
            {t("coach:invited.nothing")}
          </Text>
        ) : null}
        {p.rows.map((r) => (
          <ListRow
            key={r.section}
            title={r.title}
            subtitle={r.sub}
            leading={icons[r.section]}
            onPress={() => p.onOpen(r.section)}
            accessibilityLabel={t("coach:invited.change", { title: r.title })}
            testID={`invited-row-${r.section}`}
          />
        ))}
        {p.rows.length === 0 && p.canAddMore ? (
          <Pressable
            onPress={p.onAddMore}
            accessibilityRole="button"
            testID="invited-add-more"
            style={{ minHeight: 44, justifyContent: "center" }}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color="$accentTrainerText"
            >
              {t("coach:invited.addMore")}
            </Text>
          </Pressable>
        ) : null}
        {!p.cancelled ? (
          <Pressable
            onPress={p.onCancelInvite}
            disabled={p.busy}
            accessibilityRole="button"
            testID="invited-cancel"
            style={{ minHeight: 44, justifyContent: "center", marginTop: 8 }}
          >
            <Text
              fontFamily="$body"
              fontWeight="600"
              fontSize={13}
              color={pick("#FCA5A5", color.$errorText)}
            >
              {t("coach:invite.cancel")}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {p.declaration}
    </ScreenShell>
  );
}
