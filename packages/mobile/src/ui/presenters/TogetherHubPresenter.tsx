import type { ReactNode } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  FlatRow,
  PageButton,
  RowIcon,
  SectionHeading,
  TextAction,
} from "@/ui/components/composite";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import {
  IconDumbbell,
  IconPlus,
  IconSettings,
  IconUsers,
} from "@/ui/components/icons";
import { TogetherAthleteAvatar } from "./TogetherAthleteAvatar";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

export interface TogetherHubPartner {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  /** "July" — shown as "Partners since July". */
  since?: string;
  /** Set while the partner hosts an Online session. */
  live?: { sessionId: string; occupancy: number; workoutName?: string };
}

function partnerLine(partner: TogetherHubPartner, live: boolean): string {
  if (live && partner.live)
    return partner.live.workoutName
      ? t("together:hub.live", {
          workout: partner.live.workoutName,
          number: partner.live.occupancy,
        })
      : t("together:hub.liveUnnamed", { number: partner.live.occupancy });
  return partner.since
    ? t("together:hub.since", { month: partner.since })
    : t("together:partner");
}

/** Train › Together, flat (canvas G1): start or join, partners, settings. */
export function TogetherHubPresenter(p: {
  accessState: "pending" | "allowed" | "locked" | "unavailable";
  onUpgrade(): void;
  onRetry(): void;
  onStart(): void;
  onJoin(): void;
  partners: readonly TogetherHubPartner[];
  partnersError?: string;
  onPartner(userId: string): void;
  onAddPartner(): void;
  onSettings(): void;
  onJoinOnline(sessionId: string): void;
  refreshing: boolean;
  /** Workouts a partner logged for me (PER-254); drawn above everything. */
  waitingForYou?: ReactNode;
  /** One line at the foot of the page. */
  footnote?: ReactNode;
  onRefresh(): void;
  error?: string;
  activeWorkout?: boolean;
  onResume?(): void;
  /** Nearby is offered (TOGETHER_NEARBY_ENABLED); otherwise the copy is Online only. */
  nearby?: boolean;
}) {
  const { color } = usePalette();
  const t = useT();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={p.refreshing}
          onRefresh={p.onRefresh}
          tintColor={color.$primaryLine}
        />
      }
      contentContainerStyle={{
        flexGrow: 1,
        paddingHorizontal: 16,
        paddingTop: 4,
        paddingBottom: insets.bottom + 140,
        gap: 16,
      }}
      testID="together-hub-content"
    >
      {/* Above the access gate: a waiting workout can still be read. */}
      {p.waitingForYou}
      {p.accessState !== "allowed" ? (
        <AccessGate
          state={p.accessState}
          onUpgrade={p.onUpgrade}
          onRetry={p.onRetry}
        />
      ) : (
        <>
          {!!p.error && <Warning>{p.error}</Warning>}
          {p.activeWorkout ? (
            <View gap={10}>
              <Text color="$text2" fontFamily="$body" fontSize={13}>
                {t("together:hub.active")}
              </Text>
              <PageButton onPress={() => p.onResume?.()}>
                {t("together:back.myWorkout")}
              </PageButton>
            </View>
          ) : (
            <View>
              <FlatRow
                first
                leading={<RowIcon icon={IconDumbbell} />}
                title={t("together:hub.start")}
                detail={t("together:hub.startDetail")}
                onPress={p.onStart}
                accessibilityLabel={t("together:hub.start")}
              />
              <FlatRow
                leading={<RowIcon icon={IconUsers} />}
                title={t("together:join.title")}
                detail={
                  p.nearby
                    ? t("together:hub.joinNearby")
                    : t("together:hub.joinDetail")
                }
                onPress={p.onJoin}
                accessibilityLabel={t("together:join.title")}
              />
            </View>
          )}
          <View>
            <SectionHeading
              title={t("together:partners.title")}
              meta={p.partners.length}
            />
            {!!p.partnersError && <Warning>{p.partnersError}</Warning>}
            {p.partners.map((partner, i) => {
              const live = partner.live && !p.activeWorkout;
              const full = (partner.live?.occupancy ?? 0) >= 4;
              return (
                <FlatRow
                  key={partner.userId}
                  first={i === 0}
                  leading={
                    <TogetherAthleteAvatar
                      name={partner.name}
                      avatarUrl={partner.avatarUrl}
                      size={36}
                      tone={partner.live ? "info" : "neutral"}
                    />
                  }
                  title={partner.name}
                  detail={partnerLine(partner, !!live)}
                  onPress={() => p.onPartner(partner.userId)}
                  accessibilityLabel={t("together:partners.view", {
                    name: partner.name,
                  })}
                  trailing={
                    live ? (
                      <TextAction
                        tone={full ? "muted" : "primary"}
                        disabled={full}
                        accessibilityLabel={t("together:hub.joinName", {
                          name: partner.name,
                        })}
                        onPress={() => p.onJoinOnline(partner.live!.sessionId)}
                      >
                        {full
                          ? t("together:join.full")
                          : t("together:join.action")}
                      </TextAction>
                    ) : undefined
                  }
                />
              );
            })}
            <FlatRow
              first={p.partners.length === 0}
              leading={<RowIcon icon={IconPlus} />}
              title={t("together:partners.add")}
              titleTone="primary"
              detail={t("together:partners.addDetailYours")}
              onPress={p.onAddPartner}
              trailing={null}
            />
          </View>
          <FlatRow
            first
            leading={<RowIcon icon={IconSettings} tone="neutral" />}
            title={t("together:settings.title")}
            detail={t("together:settings.detail")}
            onPress={p.onSettings}
          />
          {p.footnote}
        </>
      )}
    </ScrollView>
  );
}

function Warning(p: { children: string }) {
  return (
    <Text
      color="$warningText"
      fontFamily="$body"
      fontSize={12}
      lineHeight={17}
      accessibilityRole="alert"
    >
      {p.children}
    </Text>
  );
}

function AccessGate(p: {
  state: "pending" | "locked" | "unavailable";
  onUpgrade(): void;
  onRetry(): void;
}) {
  const t = useT();
  if (p.state === "pending")
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="together-access-gate"
      >
        <LoadingSpinner
          size="lg"
          accessibilityLabel={t("together:access.checking")}
        />
      </View>
    );
  return (
    <View gap={12} testID="together-access-gate">
      <SectionHeading title={t("together:title")} />
      <Text color="$text2" fontFamily="$body" fontSize={13} lineHeight={19}>
        {p.state === "locked"
          ? t("together:access.paid")
          : t("together:access.unverified")}
      </Text>
      {p.state === "locked" ? (
        <>
          <PageButton onPress={p.onUpgrade}>
            {t("together:access.plans")}
          </PageButton>
          <PageButton look="outline" onPress={p.onRetry}>
            {t("together:access.again")}
          </PageButton>
        </>
      ) : (
        <PageButton onPress={p.onRetry}>
          {t("together:access.retry")}
        </PageButton>
      )}
    </View>
  );
}
