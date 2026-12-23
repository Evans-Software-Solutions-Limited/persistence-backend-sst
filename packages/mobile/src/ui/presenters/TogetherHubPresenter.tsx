import type { ReactNode } from "react";
import { RefreshControl, ScrollView } from "react-native";
import { Text, View, useTheme } from "@tamagui/core";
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
    return `Training now · ${partner.live.workoutName ? `${partner.live.workoutName} · ` : ""}${partner.live.occupancy} of 4 · Online`;
  return partner.since ? `Partners since ${partner.since}` : "Training partner";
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
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={{ flex: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={p.refreshing}
          onRefresh={p.onRefresh}
          tintColor={theme.primary.val}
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
                Your Together workout is already active.
              </Text>
              <PageButton onPress={() => p.onResume?.()}>
                Back to my workout
              </PageButton>
            </View>
          ) : (
            <View>
              <FlatRow
                first
                leading={<RowIcon icon={IconDumbbell} />}
                title="Start a session"
                detail={
                  p.nearby
                    ? "Pick a workout, then Nearby or Online"
                    : "Pick a workout, then share your code"
                }
                onPress={p.onStart}
                accessibilityLabel="Start a session"
              />
              <FlatRow
                leading={<RowIcon icon={IconUsers} />}
                title="Join a session"
                detail={
                  p.nearby
                    ? "Scan a QR, enter a code, or find one nearby"
                    : "Enter a code or scan a QR"
                }
                onPress={p.onJoin}
                accessibilityLabel="Join a session"
              />
            </View>
          )}
          <View>
            <SectionHeading
              title="Training partners"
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
                  accessibilityLabel={`View ${partner.name}`}
                  trailing={
                    live ? (
                      <TextAction
                        tone={full ? "muted" : "primary"}
                        disabled={full}
                        accessibilityLabel={`Join ${partner.name}`}
                        onPress={() => p.onJoinOnline(partner.live!.sessionId)}
                      >
                        {full ? "Full" : "Join"}
                      </TextAction>
                    ) : undefined
                  }
                />
              );
            })}
            <FlatRow
              first={p.partners.length === 0}
              leading={<RowIcon icon={IconPlus} />}
              title="Add a partner"
              titleTone="primary"
              detail="Show your QR or scan theirs"
              onPress={p.onAddPartner}
              trailing={null}
            />
          </View>
          <FlatRow
            first
            leading={<RowIcon icon={IconSettings} tone="neutral" />}
            title="Together settings"
            detail="Who can find you, sharing"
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
      color="$warning"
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
          accessibilityLabel="Checking your Together access"
        />
      </View>
    );
  return (
    <View gap={12} testID="together-access-gate">
      <SectionHeading title="Train together" />
      <Text color="$text2" fontFamily="$body" fontSize={13} lineHeight={19}>
        {p.state === "locked"
          ? "Every athlete needs a qualifying paid subscription."
          : "We couldn’t verify your Together access. Your personal workout remains available."}
      </Text>
      {p.state === "locked" ? (
        <>
          <PageButton onPress={p.onUpgrade}>View subscriptions</PageButton>
          <PageButton look="outline" onPress={p.onRetry}>
            Check access again
          </PageButton>
        </>
      ) : (
        <PageButton onPress={p.onRetry}>Retry access check</PageButton>
      )}
    </View>
  );
}
