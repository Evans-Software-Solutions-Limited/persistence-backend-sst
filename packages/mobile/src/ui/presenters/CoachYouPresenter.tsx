import { Pressable, RefreshControl, ScrollView } from "react-native";
import { Text, View } from "@tamagui/core";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import {
  FlatRow,
  RowIcon,
  SectionHeading,
  StatStrip,
  TextAction,
} from "@/ui/components/composite";
import {
  IconApple,
  IconBell,
  IconDumbbell,
  IconList,
  IconPlay,
} from "@/ui/components/icons";
import { usePalette } from "@/ui/theme/ColourMode";
import type {
  OwnSession,
  PracticeDelta,
  YouCell,
} from "@/domain/services/coachYou.service";
import { useT } from "@/ui/hooks/useT";

/**
 * <CoachYouPresenter> — the coach's iPhone You (PER-216; flat since PER-247,
 * canvas C3): who you are, Your practice (this month's strip), Your training
 * (today's own session, Plan my training, Plan my meals), Settings.
 *
 * Adherence is per area (Training x/y, Calories x/y), never one blended
 * number (Brad, 3 Dec), and says when it counts the last 7 days under the
 * month heading. No Branding row (Brad, 4 Dec, PER-217).
 *
 * Pure: every string and number arrives ready to show.
 */

export type PracticeView =
  | { state: "loading" }
  | { state: "error"; onRetry: () => void }
  | { state: "ok"; month: string; delta: PracticeDelta; cells: YouCell[] };

export type CoachYouPresenterProps = {
  initials: string;
  name: string;
  /** "Coach Pro · 14 of 20 clients"; null until the practice read lands. */
  line: string | null;
  practice: PracticeView;
  session: OwnSession | null;
  /** "Strength block week 3 of 8". */
  programme: string | null;
  /** The meal plan Fuel opens on. */
  mealPlan: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenAthleteMode: () => void;
  onStart: (workoutId: string) => void;
  onPlanTraining: () => void;
  onPlanMeals: () => void;
  onOpenNotifications: () => void;
};

function Practice(p: { practice: PracticeView }) {
  const t = useT();
  const v = p.practice;
  return (
    <View gap={8}>
      <SectionHeading
        title={t("coach:events.yourPractice")}
        meta={v.state === "ok" ? v.month : null}
        note={
          v.state === "ok" ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              lineHeight={16}
              color="$text3"
              testID="coach-you-delta"
            >
              {v.delta.text}
            </Text>
          ) : null
        }
      />
      {v.state === "ok" ? (
        <StatStrip cells={v.cells} testID="coach-you-practice" />
      ) : v.state === "loading" ? (
        <View
          height={56}
          alignItems="center"
          justifyContent="center"
          testID="coach-you-practice-loading"
        >
          <LoadingSpinner
            size="md"
            accessibilityLabel={t("coach:you.loadingPractice")}
          />
        </View>
      ) : (
        <View
          flexDirection="row"
          alignItems="center"
          gap={12}
          testID="coach-you-practice-error"
        >
          <Text flex={1} fontFamily="$body" fontSize={12.5} color="$text3">
            {t("coach:you.practiceFailed")}
          </Text>
          <TextAction
            tone="trainer"
            onPress={v.onRetry}
            testID="coach-you-practice-retry"
          >
            {t("tryAgain")}
          </TextAction>
        </View>
      )}
    </View>
  );
}

function Training(p: CoachYouPresenterProps) {
  const { color, wash } = usePalette();
  const t = useT();
  const s = p.session;
  const workoutId = s?.workoutId ?? null;
  return (
    <View>
      <SectionHeading
        title={t("coach:kinds.ownTraining")}
        link={{
          label: t("coach:you.openAthlete"),
          onPress: p.onOpenAthleteMode,
          testID: "coach-you-athlete-mode",
        }}
      />
      <FlatRow
        first
        leading={<RowIcon icon={IconDumbbell} />}
        title={s ? s.name : t("coach:you.noTraining")}
        detail={[s ? s.when : t("coach:days.today"), p.programme]
          .filter(Boolean)
          .join(" · ")}
        testID="coach-you-session"
        trailing={
          workoutId ? (
            <Pressable
              onPress={() => p.onStart(workoutId)}
              accessibilityRole="button"
              accessibilityLabel={
                s
                  ? t("coach:you.start", { name: s.name })
                  : t("coach:you.startTraining")
              }
              hitSlop={6}
              testID="coach-you-start"
              style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
            >
              <View
                width={36}
                height={36}
                borderRadius={9999}
                alignItems="center"
                justifyContent="center"
                style={{ backgroundColor: wash("primary", 0.12) }}
              >
                <IconPlay
                  size={16}
                  color={color.$primaryText}
                  fill={color.$primaryText}
                />
              </View>
            </Pressable>
          ) : null
        }
      />
      <FlatRow
        leading={<RowIcon icon={IconList} />}
        title={t("coach:you.planTraining")}
        onPress={p.onPlanTraining}
        testID="coach-you-plan-training"
      />
      <FlatRow
        leading={<RowIcon icon={IconApple} tone="gold" />}
        title={t("coach:you.planMeals")}
        detail={p.mealPlan}
        onPress={p.onPlanMeals}
        testID="coach-you-plan-meals"
      />
    </View>
  );
}

export function CoachYouPresenter(p: CoachYouPresenterProps) {
  const t = useT();
  return (
    <ScreenShell template="tab" title={t("coach:you.you")} testID="coach-you">
      <ScrollView
        testID="coach-you-scroll"
        contentContainerStyle={{
          paddingTop: 14,
          paddingHorizontal: 16,
          paddingBottom: 140,
          gap: 16,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <View flexDirection="row" alignItems="center" gap={12}>
          <View
            width={48}
            height={48}
            borderRadius={999}
            borderWidth={1.5}
            borderColor="$accentTrainerLine"
            backgroundColor="$accentTrainerGlow"
            alignItems="center"
            justifyContent="center"
            testID="coach-you-avatar"
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={16}
              color="$accentTrainerBright"
            >
              {p.initials}
            </Text>
          </View>
          <View flex={1} minWidth={0}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={17}
              lineHeight={22}
              letterSpacing={-0.3}
              color="$text"
              numberOfLines={1}
              accessibilityRole="header"
            >
              {p.name}
            </Text>
            {p.line ? (
              <Text
                fontFamily="$body"
                fontSize={12}
                lineHeight={17}
                color="$text3"
                numberOfLines={1}
                testID="coach-you-line"
              >
                {p.line}
              </Text>
            ) : null}
          </View>
        </View>
        <Practice practice={p.practice} />
        <Training {...p} />
        <View>
          <SectionHeading title={t("coach:you.settings")} />
          <FlatRow
            first
            leading={<RowIcon icon={IconBell} tone="neutral" />}
            title={t("notifications")}
            detail={t("coach:you.notificationsDetail")}
            onPress={p.onOpenNotifications}
            testID="coach-you-notifications"
          />
        </View>
      </ScrollView>
    </ScreenShell>
  );
}
