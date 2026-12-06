import type { ReactNode } from "react";
import { Pressable, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import {
  IconApple,
  IconBell,
  IconChevronR,
  IconDumbbell,
  IconPlay,
  IconSettings,
} from "@/ui/components/icons";
import { color } from "@/ui/theme/tokens";
import type {
  MealPlanRow,
  OwnSession,
  PracticeDelta,
  YouCell,
} from "@/domain/services/coachYou.service";
import { IconButton } from "./you/youKit";

/**
 * <CoachYouPresenter> — the coach's iPhone You (canvas C2c, PER-216):
 *
 *   profile header (initials, name, plan · seats, Settings) →
 *   Your practice · <month> (Active, adherence per area, Retention,
 *   Records) → Your training (today's own session with Start, the
 *   programme line, the last 7 days, Plan my training / meals, the meal
 *   plan) → Settings (Notifications).
 *
 * Adherence is per area (Training x/y, Calories x/y) where the canvas draws
 * one "Adherence" cell, and the headline is the active clients' change since
 * last month, not a blended "+3%" (Brad, 3 Dec). No Branding row: Branding
 * isn't in scope (Brad, 4 Dec, PER-217). No location in the header line:
 * nothing stores one.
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
  /** "Strength block · week 3 of 8", and who set it ("you" or a name). */
  programme: { text: string; setBy: string | null } | null;
  week: YouCell[];
  mealPlan: MealPlanRow | null;
  isRefreshing: boolean;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onOpenAthleteMode: () => void;
  onStart: (workoutId: string) => void;
  onPlanTraining: () => void;
  onPlanMeals: () => void;
  onOpenMealPlan: (planId: string) => void;
  onOpenNotifications: () => void;
};

const HAIRLINE = "rgba(255,255,255,0.06)";

/** Canvas `.eb`: 11pt, 2.6pt tracking, uppercase. */
function Eyebrow(p: { children: string; color?: string }) {
  return (
    <Text
      flex={1}
      fontFamily="$display"
      fontWeight="600"
      fontSize={11}
      lineHeight={14}
      letterSpacing={2.6}
      textTransform="uppercase"
      color={p.color ?? "$text3"}
      accessibilityRole="header"
      numberOfLines={1}
    >
      {p.children}
    </Text>
  );
}

/** Canvas `.sec`: eyebrow left, a slot right. */
function Section(p: { marginTop?: number; children: ReactNode }) {
  return (
    <View
      flexDirection="row"
      alignItems="center"
      gap={8}
      marginTop={p.marginTop ?? 22}
      marginBottom={6}
    >
      {p.children}
    </View>
  );
}

/**
 * Canvas `.strip`: hairlines above and below and between cells, mono
 * numbers with a small unit over uppercase eyebrows.
 */
export function YouStrip(p: { cells: YouCell[]; testID: string }) {
  const dense = p.cells.length > 4;
  return (
    <View
      flexDirection="row"
      paddingVertical={12}
      borderTopWidth={1}
      borderBottomWidth={1}
      borderColor="$border2"
      testID={p.testID}
    >
      {p.cells.map((c, i) => (
        <View
          key={c.key}
          flex={1}
          minWidth={0}
          gap={3}
          paddingLeft={i === 0 ? 0 : dense ? 8 : 14}
          borderLeftWidth={i === 0 ? 0 : 1}
          borderLeftColor="rgba(255,255,255,0.08)"
          accessible
          accessibilityLabel={`${c.value}${c.unit ?? ""} ${c.label}${
            c.window ? `, ${c.window.toLowerCase()}` : ""
          }`}
          testID={`${p.testID}-${c.key}`}
        >
          <Text
            fontFamily="$mono"
            fontWeight="700"
            fontSize={20}
            lineHeight={24}
            letterSpacing={-0.5}
            color={c.gold ? "$gold" : "$text"}
            numberOfLines={1}
          >
            {c.value}
            {c.unit ? (
              <Text
                fontFamily="$mono"
                fontWeight="500"
                fontSize={12}
                color="$text3"
              >
                {c.unit}
              </Text>
            ) : null}
          </Text>
          <Text
            fontFamily="$body"
            fontWeight="600"
            fontSize={dense ? 9 : 10}
            lineHeight={12}
            letterSpacing={dense ? 0.6 : 1.6}
            textTransform="uppercase"
            color="$text3"
            numberOfLines={1}
          >
            {c.label}
          </Text>
          {c.window ? (
            <Text
              fontFamily="$body"
              fontSize={9.5}
              lineHeight={12}
              color="$text4"
              numberOfLines={1}
              testID={`${p.testID}-${c.key}-window`}
            >
              {c.window}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}

/** Canvas `.act.cy`: a 40pt cyan pill with an icon. */
function PlanButton(p: {
  label: string;
  icon: ReactNode;
  onPress: () => void;
  testID: string;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      testID={p.testID}
      style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}
    >
      <View
        height={40}
        borderRadius={999}
        borderWidth={1}
        borderColor="rgba(34,211,238,0.45)"
        backgroundColor="$primaryDim"
        flexDirection="row"
        alignItems="center"
        justifyContent="center"
        gap={6}
        paddingHorizontal={14}
      >
        {p.icon}
        <Text
          fontFamily="$display"
          fontWeight="600"
          fontSize={13}
          color="$primaryBright"
          numberOfLines={1}
        >
          {p.label}
        </Text>
      </View>
    </Pressable>
  );
}

/** Canvas `.row`: icon, title over subtitle, chevron, hairline under. */
function Row(p: {
  icon: ReactNode;
  title: string;
  subtitle: ReactNode;
  onPress?: () => void;
  testID: string;
}) {
  const body = (
    <View
      flexDirection="row"
      alignItems="center"
      gap={12}
      paddingVertical={12}
      borderBottomWidth={1}
      borderColor={HAIRLINE}
    >
      {p.icon}
      <View flex={1} minWidth={0} gap={2}>
        <Text
          fontFamily="$display"
          fontWeight="500"
          fontSize={15}
          lineHeight={20}
          color="$text"
          textAlign="left"
          numberOfLines={1}
        >
          {p.title}
        </Text>
        <Text
          fontFamily="$body"
          fontSize={12}
          lineHeight={16}
          color="$text3"
          textAlign="left"
          numberOfLines={1}
        >
          {p.subtitle}
        </Text>
      </View>
      {p.onPress ? <IconChevronR size={16} color={color.$text4} /> : null}
    </View>
  );
  if (!p.onPress) return <View testID={p.testID}>{body}</View>;
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.title}
      testID={p.testID}
    >
      {body}
    </Pressable>
  );
}

/** "Strength block · week 3 of 8 · set by you" ("set by …" in cyan). */
function ProgrammeLine(p: { text: string; setBy: string | null }) {
  return (
    <Text
      fontFamily="$body"
      fontSize={12}
      lineHeight={16}
      color="$text3"
      numberOfLines={1}
      testID="coach-you-programme"
    >
      {p.text}
      {p.setBy ? (
        <>
          {" · "}
          <Text fontFamily="$body" fontSize={12} color="$primaryBright">
            set by {p.setBy}
          </Text>
        </>
      ) : null}
    </Text>
  );
}

function Practice(p: { practice: PracticeView }) {
  const v = p.practice;
  return (
    <>
      <Section>
        <Eyebrow color={color.$accentTrainer}>
          {v.state === "ok" ? `Your practice · ${v.month}` : "Your practice"}
        </Eyebrow>
        {v.state === "ok" ? (
          <Text
            fontFamily="$body"
            fontWeight="500"
            fontSize={11.5}
            color={v.delta.tone === "up" ? "$success" : "$text3"}
            testID="coach-you-delta"
          >
            {v.delta.text}
          </Text>
        ) : null}
      </Section>
      {v.state === "ok" ? (
        <YouStrip cells={v.cells} testID="coach-you-practice" />
      ) : v.state === "loading" ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          color="$text3"
          paddingVertical={12}
          testID="coach-you-practice-loading"
        >
          Loading your practice…
        </Text>
      ) : (
        <View
          flexDirection="row"
          alignItems="center"
          gap={12}
          paddingVertical={12}
          testID="coach-you-practice-error"
        >
          <Text flex={1} fontFamily="$body" fontSize={12.5} color="$text3">
            Couldn&apos;t load your practice.
          </Text>
          <Pressable
            onPress={v.onRetry}
            accessibilityRole="button"
            hitSlop={8}
            testID="coach-you-practice-retry"
          >
            <Text
              fontFamily="$display"
              fontWeight="600"
              fontSize={13}
              color="$accentTrainer"
            >
              Try again
            </Text>
          </Pressable>
        </View>
      )}
    </>
  );
}

function Training(p: CoachYouPresenterProps) {
  const s = p.session;
  const workoutId = s?.workoutId ?? null;
  return (
    <>
      <Section marginTop={24}>
        <Eyebrow color={color.$primary}>Your training</Eyebrow>
        <Pressable
          onPress={p.onOpenAthleteMode}
          accessibilityRole="button"
          hitSlop={8}
          testID="coach-you-athlete-mode"
        >
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={13}
            color="$primary"
          >
            Open athlete mode
          </Text>
        </Pressable>
      </Section>
      <View
        flexDirection="row"
        alignItems="center"
        gap={12}
        paddingTop={6}
        paddingBottom={12}
        testID="coach-you-session"
      >
        <View flex={1} minWidth={0}>
          <Text fontFamily="$body" fontSize={12} color="$text3">
            {s ? s.when : "Today"}
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={20}
            lineHeight={26}
            letterSpacing={-0.3}
            color="$text"
            numberOfLines={1}
          >
            {s ? s.name : "No training booked"}
          </Text>
          {p.programme ? <ProgrammeLine {...p.programme} /> : null}
        </View>
        {workoutId ? (
          <Pressable
            onPress={() => p.onStart(workoutId)}
            accessibilityRole="button"
            accessibilityLabel={`Start ${s?.name ?? "training"}`}
            testID="coach-you-start"
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <View
              height={44}
              paddingHorizontal={18}
              borderRadius={14}
              backgroundColor="$primary"
              flexDirection="row"
              alignItems="center"
              gap={8}
            >
              <IconPlay size={16} color={color.$primaryInk} />
              <Text
                fontFamily="$display"
                fontWeight="600"
                fontSize={14}
                color="$primaryInk"
              >
                Start
              </Text>
            </View>
          </Pressable>
        ) : null}
      </View>
      <YouStrip cells={p.week} testID="coach-you-week" />
      <View flexDirection="row" gap={8} marginTop={12}>
        <PlanButton
          label="Plan my training"
          icon={<IconDumbbell size={16} color={color.$primaryBright} />}
          onPress={p.onPlanTraining}
          testID="coach-you-plan-training"
        />
        <PlanButton
          label="Plan my meals"
          icon={<IconApple size={16} color={color.$primaryBright} />}
          onPress={p.onPlanMeals}
          testID="coach-you-plan-meals"
        />
      </View>
      {p.mealPlan ? (
        <View marginTop={4}>
          <Row
            icon={<IconApple size={18} color={color.$primary} />}
            title={p.mealPlan.name}
            subtitle={`${p.mealPlan.macros} · set by ${p.mealPlan.setBy}`}
            onPress={
              p.mealPlan.editable
                ? () => p.onOpenMealPlan(p.mealPlan!.planId)
                : undefined
            }
            testID="coach-you-meal-plan"
          />
        </View>
      ) : null}
    </>
  );
}

export function CoachYouPresenter(p: CoachYouPresenterProps) {
  const insets = useSafeAreaInsets();
  return (
    <View flex={1} paddingTop={insets.top} testID="coach-you">
      <ScrollView
        testID="coach-you-scroll"
        contentContainerStyle={{
          paddingTop: 8,
          paddingHorizontal: 20,
          paddingBottom: 140,
        }}
        refreshControl={
          <RefreshControl refreshing={p.isRefreshing} onRefresh={p.onRefresh} />
        }
      >
        <View flexDirection="row" alignItems="center" gap={12}>
          <View
            width={52}
            height={52}
            borderRadius={999}
            borderWidth={2}
            borderColor="$accentTrainer"
            backgroundColor="$accentTrainerGlow"
            alignItems="center"
            justifyContent="center"
            testID="coach-you-avatar"
          >
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={17}
              color="$accentTrainerBright"
            >
              {p.initials}
            </Text>
          </View>
          <View flex={1} minWidth={0}>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={24}
              lineHeight={30}
              letterSpacing={-0.5}
              color="$text"
              numberOfLines={1}
              accessibilityRole="header"
            >
              {p.name}
            </Text>
            {p.line ? (
              <Text
                fontFamily="$body"
                fontSize={12.5}
                color="$text3"
                numberOfLines={1}
                testID="coach-you-line"
              >
                {p.line}
              </Text>
            ) : null}
          </View>
          <IconButton
            label="Settings"
            onPress={p.onOpenSettings}
            testID="coach-you-settings"
          >
            <IconSettings size={18} color={color.$text} />
          </IconButton>
        </View>

        <Practice practice={p.practice} />
        <Training {...p} />

        <Section marginTop={18}>
          <Eyebrow>Settings</Eyebrow>
        </Section>
        <Row
          icon={<IconBell size={18} color={color.$text3} />}
          title="Notifications"
          subtitle="Which client events reach you"
          onPress={p.onOpenNotifications}
          testID="coach-you-notifications"
        />
      </ScrollView>
    </View>
  );
}
