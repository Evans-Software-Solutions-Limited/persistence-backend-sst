import { useRef, type ReactNode } from "react";
import { RefreshControl, ScrollView, Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import {
  Avatar,
  Bar,
  Btn,
  Card,
  IconBtn,
  Pill,
} from "@/ui/components/foundation";
import { toneHex, type Tone } from "@/ui/components/foundation/tones";
import { ProgrammeCard, Section } from "@/ui/components/composite";
import {
  IconBack,
  IconCalendar,
  IconEdit,
  IconInfo,
  IconMessage,
  IconMore_v,
  IconNote,
  IconPlus,
  IconSparkles,
  IconTarget,
} from "@/ui/components/icons";
import {
  BodyTrendPresenter,
  type TrendData,
} from "@/ui/presenters/BodyTrendPresenter";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import type { ApiError } from "@/shared/errors";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import type {
  AdherenceModule,
  AiSummaryModule,
  CalorieHitModule,
  ClientDetail,
  GoalModule,
  HabitsModule,
} from "@/domain/models/clientDetail";
import type { ActiveProgramme } from "@/domain/models/progress";
import type { CoachClientAssignment } from "@/domain/ports/api.port";
import { relativeTime } from "@/ui/presenters/coach/RecentActivityFeedPresenter";
import { FrameSlot } from "@/ui/presenters/coach/FrameSlot";

/**
 * <ClientDetailPresenter> — the Client Detail screen (M8 Coach Phase 5).
 * PER-151: Overview follows the C3 canvas order (K2b, C3b–c, C10f band):
 *
 *   ClientHeader → tab strip → LiveSessionCTA → QuickActionsRow →
 *   [This week · PER-127] → AI summary [PER-128; today's card meanwhile] →
 *   [Last 7 days] → [Muscles · PER-142] → ProgrammeCard → Upcoming →
 *   GoalCard → Body trend → TargetsCard → AdherenceBreakdown →
 *   [Latest check-in] → [Progress photos] → CoachNotesCard.
 *
 * Bracketed sections are `overviewSlots` (dashed placeholders until filled).
 *
 * Pure presentational; cache-first (renders whatever aggregate data is present,
 * blocking loader/error only when there's nothing at all — the CoachYou
 * pattern). Trainer-purple accent throughout. All actions are lifted to the
 * container; LiveSessionCTA is display-only (no on-behalf session logging this
 * phase — open decision ①).
 */

const BAND_TONE: Record<NonNullable<AdherenceModule["band"]>, Tone> = {
  stellar: "gold",
  strong: "success",
  wobbling: "gold",
  atRisk: "ember",
  crisis: "error",
};

const BAND_LABEL: Record<NonNullable<AdherenceModule["band"]>, string> = {
  stellar: "Stellar",
  strong: "Strong",
  wobbling: "Wobbling",
  atRisk: "At risk",
  crisis: "Crisis",
};

export type ClientDetailProps = {
  /** The aggregate payload, or null before the first fetch resolves. */
  detail: ClientDetail | null;
  /** Fallback header name (from route params) before the aggregate lands. */
  clientName: string | null;
  bodyTrend: { weight: TrendData & { unit: "kg" | "lb" }; bodyFat: TrendData };
  /** The viewing coach's weight-display preference (PER-98); defaults to kg. */
  weightUnit?: WeightUnit;
  /** The client's live programme, or null (specs/19-programs AC 4.5). */
  activeProgramme: ActiveProgramme | null;
  /** The client's OPEN assignments — the M18 Upcoming-sessions surface. */
  assignments: CoachClientAssignment[];
  /** True until the first aggregate/trend fetch resolves. */
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  onRefresh: () => void;
  onBack: () => void;
  onLogWeight: () => void;
  onManageHabits: () => void;
  /** QuickActionsRow — Assign → AssignWorkoutSheet. */
  onAssignWorkout: () => void;
  /** QuickActionsRow — Macros → EditNutritionTargetsSheet. */
  onEditTargets: () => void;
  /** QuickActionsRow — Goals → AssignGoalSheet (create). */
  onAssignGoal: () => void;
  /** QuickActionsRow — Brief → SendBriefSheet (M17 Send brief). */
  onSendBrief: () => void;
  /** Upcoming-sessions row Swap → SwapWorkoutSheet (M18). */
  onSwapWorkout: (assignment: CoachClientAssignment) => void;
  /** Upcoming-sessions row Start → open the athlete active-session on the
   *  coach's device in `withClient` mode (M18 Start-live). */
  onStartSession: (assignment: CoachClientAssignment) => void;
  /** GoalCard pencil → AssignGoalSheet (edit) — only offered when assignedByCoach. */
  onEditGoal: () => void;
  /** Tap the ProgrammeCard → open the programme editor. */
  onOpenProgramme: () => void;
  /** Open the assign-programme sheet (client-anchored). */
  onAssignProgramme: () => void;
  /** Notes card "+" → open the note composer (create). */
  onAddNote: () => void;
  /** Tap a note → open the note composer (edit/delete). */
  onEditNote: (note: ClientDetail["notes"][number]) => void;
  /** True while an AI-summary generate/refresh is in flight (Phase 6). */
  isGeneratingSummary: boolean;
  /** Whether the device is online — AI generation is online-only. */
  online: boolean;
  /** Regenerate tap → POST ai-summary { manual: true }, then refresh. */
  onRegenerateSummary: () => void;
  /**
   * The header "More" kebab → the destructive Remove-client confirm (spec 25
   * coach↔client offboarding AC-4.1). The container owns the confirm dialog
   * and mutation; this is a single tap-through since there is only one
   * action on the menu today.
   */
  onRemoveClient: () => void;
  /** PER-136: the header message button opens the conversation. */
  onMessage?: () => void;
  /** PER-129: the C3 tab strip, under the header. */
  tabStrip?: ReactNode;
  /**
   * PER-129: the open tab's body when it isn't Overview. Overview (null) is
   * the C3 frame below (PER-151).
   */
  tabBody?: ReactNode;
  /** PER-151: sections other tickets put on the C3 Overview. */
  overviewSlots?: ClientOverviewSlots;
  /** PER-151: a section link opens one of the client's tabs. */
  onOpenTab?: (tab: OverviewLinkTab) => void;
  /** PER-144: the header calendar button opens the C4c schedule sheet. */
  onSchedule?: () => void;
};

/** PER-151: the tabs an Overview section links to. */
export type OverviewLinkTab = "check-ins" | "photos";

/**
 * PER-151: what other tickets put on the client's Overview (C3, K2b, C3b–c).
 * Every slot is optional. An empty slot shows a dashed placeholder naming
 * its ticket, except the AI summary, which shows the existing summary card
 * until PER-128 replaces it. A filled slot replaces the placeholder,
 * heading included.
 */
export type ClientOverviewSlots = {
  /** PER-127: the "This week" band that leads the page (C10f), per area. */
  thisWeek?: ReactNode;
  /** PER-128: the AI weekly summary grid (headline, areas, "Worth a check-in"). */
  aiSummary?: ReactNode;
  /** Training · last 7 days: the week strip, sessions and totals. */
  lastSevenDays?: ReactNode;
  /** PER-142: Worked map, "Muscles hit · last 7 days", "+N more", PRs carousel. */
  muscles?: ReactNode;
  /** Latest check-in, with Review. */
  checkIn?: ReactNode;
  /** Latest progress photos, with Compare. */
  photos?: ReactNode;
};

export function ClientDetailPresenter(props: ClientDetailProps) {
  const {
    detail,
    clientName,
    bodyTrend,
    weightUnit = "kg",
    activeProgramme,
    assignments,
    isLoading,
    isRefreshing,
    error,
    onRefresh,
    onBack,
    onLogWeight,
    onManageHabits,
    onAssignWorkout,
    onEditTargets,
    onAssignGoal,
    onSendBrief,
    onSwapWorkout,
    onStartSession,
    onEditGoal,
    onOpenProgramme,
    onAssignProgramme,
    onAddNote,
    onEditNote,
    isGeneratingSummary,
    online,
    onRegenerateSummary,
    onRemoveClient,
  } = props;

  const insets = useSafeAreaInsets();
  const slots = props.overviewSlots ?? {};
  const scrollRef = useRef<ScrollView>(null);
  const { onOpenTab } = props;
  // A section link sits far down the Overview. Without this the new tab
  // opens at the old offset, header off-screen. The tab strip keeps its
  // offset: it sits under the header, so the coach is already near the top.
  const openTab = onOpenTab
    ? (tab: OverviewLinkTab) => {
        scrollRef.current?.scrollTo({ y: 0, animated: false });
        onOpenTab(tab);
      }
    : undefined;

  if (isLoading && detail === null) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="client-detail-loader"
      >
        <PLogoDrawLoader />
      </View>
    );
  }
  if (error && detail === null) {
    return (
      <View flex={1} testID="client-detail-error-state">
        <ErrorState message="Couldn't load this client." onRetry={onRefresh} />
      </View>
    );
  }

  return (
    <View flex={1} paddingTop={insets.top} testID="client-detail">
      <ScrollView
        ref={scrollRef}
        testID="client-detail-scroll"
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 100 }}
        refreshControl={
          <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
        }
      >
        <ClientHeader
          detail={detail}
          fallbackName={clientName}
          activeProgramme={activeProgramme}
          onBack={onBack}
          onRemoveClient={onRemoveClient}
          onMessage={props.onMessage}
          onSchedule={props.onSchedule}
        />
        {props.tabStrip}

        {props.tabBody ? (
          props.tabBody
        ) : (
          // PER-151: the C3 Overview frame (K2b, C3b–c, C10f band), one
          // column in the canvas order: plan line and actions, This week,
          // AI summary, training and muscles, programmes, body, nutrition,
          // check-in, photos, notes. Existing cards keep their data.
          <View
            paddingHorizontal={16}
            gap={16}
            marginTop={4}
            testID="client-overview"
          >
            <LiveSessionCTA activeProgramme={activeProgramme} />

            <QuickActionsRow
              onAssignWorkout={onAssignWorkout}
              onEditTargets={onEditTargets}
              onAssignGoal={onAssignGoal}
              onSendBrief={onSendBrief}
            />

            <FrameSlot
              id="this-week"
              title="This week"
              ticket="PER-127"
              content={slots.thisWeek}
            />

            {slots.aiSummary ?? (
              <AISummaryCard
                aiSummary={detail?.aiSummary ?? null}
                isGenerating={isGeneratingSummary}
                online={online}
                onRegenerate={onRegenerateSummary}
              />
            )}

            <FrameSlot
              id="last-7-days"
              title="Last 7 days · training"
              content={slots.lastSevenDays}
            />

            <FrameSlot
              id="muscles"
              title="Muscles · last 7 days"
              ticket="PER-142"
              content={slots.muscles}
            />

            <ProgrammeSection
              activeProgramme={activeProgramme}
              onOpenProgramme={onOpenProgramme}
              onAssignProgramme={onAssignProgramme}
              onAssignWorkout={onAssignWorkout}
            />

            <UpcomingSessionsCard
              assignments={assignments}
              onSwap={onSwapWorkout}
              onStart={onStartSession}
            />

            {detail?.goal ? (
              <GoalCard
                goal={detail.goal}
                weightUnit={weightUnit}
                onEdit={onEditGoal}
              />
            ) : null}

            {/* Body-trend + Log-weight kept from #146 (open decision ②),
              slotted after the goal per the brief. */}
            <BodyTrendSection
              bodyTrend={bodyTrend}
              isLoading={isLoading}
              error={error}
              onLogWeight={onLogWeight}
            />

            <TargetsCard
              calorieHit={detail?.calorieHit ?? null}
              habits={detail?.habits ?? null}
              onEditCalories={onEditTargets}
              onManageHabits={onManageHabits}
            />

            <AdherenceBreakdown adherence={detail?.adherence ?? null} />

            <FrameSlot
              id="check-in"
              title="Latest check-in"
              content={slots.checkIn}
              link={
                openTab
                  ? {
                      label: "Check-ins",
                      onPress: () => openTab("check-ins"),
                    }
                  : undefined
              }
            />

            <FrameSlot
              id="photos"
              title="Progress photos"
              content={slots.photos}
              link={
                openTab
                  ? {
                      label: "Compare",
                      onPress: () => openTab("photos"),
                    }
                  : undefined
              }
            />

            <CoachNotesCard
              notes={detail?.notes ?? []}
              onAddNote={onAddNote}
              onEditNote={onEditNote}
            />
          </View>
        )}
      </ScrollView>
    </View>
  );
}

// ── ClientHeader ────────────────────────────────────────────────────────────
function ClientHeader({
  detail,
  fallbackName,
  activeProgramme,
  onBack,
  onRemoveClient,
  onMessage,
  onSchedule,
}: {
  detail: ClientDetail | null;
  fallbackName: string | null;
  activeProgramme: ActiveProgramme | null;
  onBack: () => void;
  onRemoveClient: () => void;
  onMessage?: () => void;
  onSchedule?: () => void;
}) {
  // QA-15 (device-QA batch, BRIEF-7): a `??` chain doesn't catch an empty
  // string (onboarding may not have set a name yet), so fall back explicitly
  // — mirrors ClientRow's "New client" fallback.
  const name =
    detail?.client.name?.trim() || fallbackName?.trim() || "New client";
  // Same empty-string guard as `name`: `??` would let a stored "" through and
  // render a blank avatar (QA-15).
  const initials =
    detail?.client.initials?.trim() ||
    (fallbackName ? initialsOf(fallbackName) : "") ||
    "?";
  const age = detail?.client.ageYears ?? null;
  const heightCm = detail?.client.heightCm ?? null;
  const programmeLabel = activeProgramme?.name ?? null;

  // Age · height · programme — hide null segments (design.md § client header).
  const metaParts: string[] = [];
  if (age != null) metaParts.push(`Age ${age}`);
  if (heightCm != null) metaParts.push(`${heightCm} cm`);
  if (programmeLabel) metaParts.push(programmeLabel);
  const meta = metaParts.join(" · ");

  const missed = missedCount(detail);
  const week = activeProgramme?.week ?? null;
  const totalWeeks = activeProgramme?.totalWeeks ?? null;

  return (
    <View>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingHorizontal={16}
        paddingTop={8}
        paddingBottom={12}
      >
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to clients"
          testID="client-detail-back"
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <View flexDirection="row" alignItems="center" gap={4} padding={6}>
            <IconBack size={18} color="#C2C2CE" />
            <Text fontFamily="$body" fontSize={13.5} color="$text2">
              Clients
            </Text>
          </View>
        </Pressable>
        <View flexDirection="row" gap={6}>
          {onSchedule ? (
            <IconBtn
              icon={<IconCalendar size={17} />}
              tone="ghost"
              accessibilityLabel="Schedule a session"
              testID="client-detail-schedule"
              onPress={onSchedule}
            />
          ) : null}
          <IconBtn
            icon={<IconMessage size={17} />}
            tone="ghost"
            accessibilityLabel="Message client"
            testID="client-detail-message"
            onPress={onMessage}
          />
          <IconBtn
            icon={<IconMore_v size={17} />}
            tone="ghost"
            accessibilityLabel="More"
            testID="client-detail-more"
            onPress={onRemoveClient}
          />
        </View>
      </View>

      <View
        flexDirection="row"
        gap={14}
        alignItems="center"
        paddingHorizontal={20}
        paddingBottom={14}
      >
        <Avatar initials={initials} size={64} tone="trainer" />
        <View flex={1}>
          <Text
            fontFamily="$display"
            fontWeight="800"
            fontSize={22}
            letterSpacing={-0.5}
            color="$text"
            numberOfLines={1}
            testID="client-detail-name"
          >
            {name}
          </Text>
          {meta ? (
            <Text
              fontFamily="$body"
              fontSize={12}
              color="$text3"
              marginTop={2}
              testID="client-detail-meta"
            >
              {meta}
            </Text>
          ) : null}
          <View flexDirection="row" gap={6} marginTop={8}>
            {missed != null && missed > 0 ? (
              <Pill tone="ember" size="xs" testID="client-detail-missed-pill">
                {`${missed} missed`}
              </Pill>
            ) : null}
            {week != null && totalWeeks != null ? (
              <Pill tone="trainer" size="xs" testID="client-detail-week-pill">
                {`WK ${week}/${totalWeeks}`}
              </Pill>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

// ── LiveSessionCTA (display-only) ────────────────────────────────────────────
function LiveSessionCTA({
  activeProgramme,
}: {
  activeProgramme: ActiveProgramme | null;
}) {
  const trainerGlow = toneHex("trainer").glow;

  if (!activeProgramme) {
    return (
      <Card
        pad={16}
        radius={18}
        accent="trainer"
        testID="client-detail-live-session"
      >
        <View flexDirection="row" alignItems="center" gap={6} marginBottom={4}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
          >
            Today&rsquo;s session
          </Text>
        </View>
        <Text
          fontFamily="$body"
          fontSize={13}
          color="$text3"
          testID="client-detail-live-session-empty"
        >
          No active programme — assign one to schedule this client&rsquo;s
          training.
        </Text>
      </Card>
    );
  }

  const weekLabel =
    activeProgramme.totalWeeks != null
      ? `Week ${activeProgramme.week} of ${activeProgramme.totalWeeks}`
      : `Week ${activeProgramme.week}`;

  return (
    <Card
      pad={0}
      radius={18}
      accent="trainer"
      testID="client-detail-live-session"
      style={{ backgroundColor: trainerGlow }}
    >
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        gap={12}
        padding={16}
      >
        <View flex={1}>
          <View
            flexDirection="row"
            alignItems="center"
            gap={6}
            marginBottom={4}
          >
            <View
              width={6}
              height={6}
              borderRadius={9999}
              backgroundColor="$success"
            />
            <Text
              fontFamily="$display"
              fontSize={10.5}
              fontWeight="600"
              letterSpacing={1.7}
              textTransform="uppercase"
              color="$success"
            >
              Current programme
            </Text>
          </View>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            color="$text"
            numberOfLines={1}
            testID="client-detail-live-session-workout"
          >
            {activeProgramme.name}
          </Text>
          <Text fontFamily="$body" fontSize={11.5} color="$text3" marginTop={2}>
            {weekLabel}
          </Text>
        </View>
      </View>
    </Card>
  );
}

// ── UpcomingSessionsCard (M18 Live-session) ──────────────────────────────────
function UpcomingSessionsCard({
  assignments,
  onSwap,
  onStart,
}: {
  assignments: CoachClientAssignment[];
  onSwap: (assignment: CoachClientAssignment) => void;
  onStart: (assignment: CoachClientAssignment) => void;
}) {
  if (assignments.length === 0) return null;

  return (
    <Card pad={16} radius={16} testID="client-detail-upcoming-sessions">
      <Text
        fontFamily="$display"
        fontSize={10.5}
        fontWeight="600"
        letterSpacing={1.7}
        textTransform="uppercase"
        color="$text3"
        marginBottom={12}
      >
        Upcoming sessions
      </Text>
      <View gap={10}>
        {assignments.map((a) => (
          <View
            key={a.assignmentId}
            flexDirection="row"
            alignItems="center"
            gap={12}
            testID={`upcoming-session-${a.assignmentId}`}
          >
            <View flex={1}>
              <View flexDirection="row" alignItems="center" gap={6}>
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={14}
                  color="$text"
                  numberOfLines={1}
                >
                  {a.name ?? "Workout"}
                </Text>
                {a.isSwapped ? (
                  <Pill
                    tone="trainer"
                    testID={`upcoming-swapped-${a.assignmentId}`}
                  >
                    Swapped
                  </Pill>
                ) : null}
              </View>
              <Text
                fontFamily="$body"
                fontSize={11.5}
                color="$text3"
                marginTop={2}
              >
                {a.dueDate ? `Due ${a.dueDate}` : "No due date"}
                {a.isProgrammeOccurrence ? " · Programme" : ""}
              </Text>
            </View>
            <View flexDirection="row" gap={8}>
              <Btn
                variant="filled"
                tone="trainer"
                size="sm"
                onPress={() => onStart(a)}
                testID={`upcoming-start-${a.assignmentId}`}
              >
                Start
              </Btn>
              <Btn
                variant="soft"
                tone="trainer"
                size="sm"
                onPress={() => onSwap(a)}
                testID={`upcoming-swap-${a.assignmentId}`}
              >
                Swap
              </Btn>
            </View>
          </View>
        ))}
      </View>
    </Card>
  );
}

// ── QuickActionsRow ──────────────────────────────────────────────────────────
function QuickActionsRow({
  onAssignWorkout,
  onEditTargets,
  onAssignGoal,
  onSendBrief,
}: {
  onAssignWorkout: () => void;
  onEditTargets: () => void;
  onAssignGoal: () => void;
  onSendBrief: () => void;
}) {
  // Prototype has Assign / Macros / Goals / Schedule; Schedule is HIDDEN
  // (scheduling domain parked, design.md ~765) — Brief (M17) took the fourth
  // slot. The one-tap Create-and-assign action (Workout Authoring v2
  // STORY-007) was REMOVED (specs/milestones/WORKOUT-AUTHORING-V2 revision) —
  // coaches create a workout via the coach Workout Library and assign it via
  // the existing AssignWorkoutSheet.
  const actions: {
    key: string;
    label: string;
    tone: Tone;
    onPress: () => void;
    testID: string;
  }[] = [
    {
      key: "assign",
      label: "Assign",
      tone: "primary",
      onPress: onAssignWorkout,
      testID: "quick-action-assign",
    },
    {
      key: "macros",
      label: "Macros",
      tone: "gold",
      onPress: onEditTargets,
      testID: "quick-action-macros",
    },
    {
      key: "goals",
      label: "Goals",
      tone: "trainer",
      onPress: onAssignGoal,
      testID: "quick-action-goals",
    },
    {
      key: "brief",
      label: "Brief",
      tone: "ember",
      onPress: onSendBrief,
      testID: "quick-action-brief",
    },
  ];

  return (
    <View flexDirection="row" gap={8} testID="client-detail-quick-actions">
      {actions.map((a) => (
        <Pressable
          key={a.key}
          onPress={a.onPress}
          accessibilityRole="button"
          accessibilityLabel={a.label}
          testID={a.testID}
          style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.7 : 1 })}
        >
          <View
            alignItems="center"
            gap={6}
            paddingVertical={12}
            paddingHorizontal={6}
            backgroundColor="$surface2"
            borderColor="$border"
            borderWidth={1}
            borderRadius={12}
          >
            <IconTarget size={16} color={toneHex(a.tone).base} />
            <Text
              fontFamily="$display"
              fontSize={11}
              fontWeight="500"
              color="$text2"
            >
              {a.label}
            </Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

// ── AISummaryCard (STORY-014, Phase 6) ───────────────────────────────────────
function AISummaryCard({
  aiSummary,
  isGenerating,
  online,
  onRegenerate,
}: {
  aiSummary: AiSummaryModule | null;
  isGenerating: boolean;
  online: boolean;
  onRegenerate: () => void;
}) {
  const summary = aiSummary?.summary ?? null;
  const generatedAt = aiSummary?.generatedAt ?? null;
  // The Regenerate affordance: only when the server says the one manual refresh
  // is still available (row exists, unused, ai_access, under ceiling) AND we're
  // online AND nothing is already in flight.
  const canRegenerate =
    (aiSummary?.canManualRefresh ?? false) && online && !isGenerating;

  return (
    <Card
      pad={16}
      radius={18}
      accent="trainer"
      testID="client-detail-ai-summary"
    >
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        marginBottom={12}
      >
        <View flexDirection="row" alignItems="center" gap={8}>
          <IconSparkles size={16} color={toneHex("trainer").base} />
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$accentTrainer"
          >
            AI weekly summary
          </Text>
        </View>
        {summary != null && generatedAt != null ? (
          <Text
            fontFamily="$body"
            fontSize={11}
            color="$text3"
            testID="client-detail-ai-summary-updated"
          >
            Updated {relativeTime(generatedAt, Date.now())} ago
          </Text>
        ) : null}
      </View>

      {isGenerating ? (
        <View
          flexDirection="row"
          alignItems="center"
          gap={8}
          testID="client-detail-ai-summary-generating"
        >
          <LoadingSpinner
            size="sm"
            color={toneHex("trainer").base}
            accessibilityLabel="Generating today's summary"
          />
          <Text fontFamily="$body" fontSize={14} lineHeight={20} color="$text3">
            Generating today’s summary…
          </Text>
        </View>
      ) : summary != null ? (
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color="$text"
          testID="client-detail-ai-summary-text"
        >
          {summary}
        </Text>
      ) : (
        <Text
          fontFamily="$body"
          fontSize={14}
          lineHeight={20}
          color="$text3"
          testID="client-detail-ai-summary-empty"
        >
          {online
            ? "No summary yet — one will be generated from this client’s recent training and nutrition."
            : "Connect to the internet to generate this client’s AI summary."}
        </Text>
      )}

      {summary != null ? (
        <View marginTop={12} alignSelf="flex-start">
          <Btn
            variant="soft"
            tone="trainer"
            size="sm"
            disabled={!canRegenerate}
            onPress={onRegenerate}
            testID="client-detail-ai-regenerate"
          >
            {aiSummary?.canManualRefresh
              ? "Regenerate"
              : "Next update tomorrow"}
          </Btn>
        </View>
      ) : null}
    </Card>
  );
}

// ── GoalCard ─────────────────────────────────────────────────────────────────
function GoalCard({
  goal,
  weightUnit,
  onEdit,
}: {
  goal: GoalModule;
  weightUnit: WeightUnit;
  onEdit: () => void;
}) {
  const { startKg, nowKg, targetKg } = goal.weight;
  const pct = goal.pct ?? 0;

  return (
    <Card pad={16} radius={16} testID="client-detail-goal">
      <View
        flexDirection="row"
        alignItems="flex-start"
        justifyContent="space-between"
        marginBottom={12}
      >
        <View flex={1}>
          <Text
            fontFamily="$display"
            fontSize={10.5}
            fontWeight="600"
            letterSpacing={1.7}
            textTransform="uppercase"
            color="$text3"
            marginBottom={4}
          >
            Primary goal
          </Text>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            color="$text"
            testID="client-detail-goal-title"
          >
            {goal.title}
          </Text>
          {goal.assignedByCoach ? (
            <Text
              fontFamily="$body"
              fontSize={11.5}
              color="$text3"
              marginTop={2}
              testID="client-detail-goal-attribution"
            >
              Goal set by you
            </Text>
          ) : null}
        </View>
        {goal.assignedByCoach ? (
          <IconBtn
            icon={<IconEdit size={14} />}
            tone="ghost"
            size={32}
            onPress={onEdit}
            accessibilityLabel="Edit goal"
            testID="client-detail-goal-edit"
          />
        ) : null}
      </View>

      {goal.pct != null ? (
        <Bar
          pct={pct}
          color={toneHex("gold").base}
          height={4}
          glow
          testID="client-detail-goal-bar"
        />
      ) : null}

      <View flexDirection="row" justifyContent="space-between" marginTop={8}>
        <GoalTick
          label="Start"
          value={weightText(startKg, goal.unit, weightUnit)}
        />
        <GoalTick
          label="Now"
          value={weightText(nowKg, goal.unit, weightUnit)}
          accent
        />
        <GoalTick
          label="Target"
          value={weightText(targetKg, goal.unit, weightUnit)}
          align="right"
        />
      </View>
    </Card>
  );
}

function GoalTick({
  label,
  value,
  accent = false,
  align = "left",
}: {
  label: string;
  value: string;
  accent?: boolean;
  align?: "left" | "right";
}) {
  return (
    <View style={{ alignItems: align === "right" ? "flex-end" : "flex-start" }}>
      <Text
        fontFamily="$display"
        fontSize={9}
        fontWeight="600"
        letterSpacing={0.9}
        textTransform="uppercase"
        color={accent ? "$gold" : "$text3"}
      >
        {label}
      </Text>
      <Text
        fontFamily="$mono"
        fontSize={accent ? 14 : 12}
        fontWeight={accent ? "700" : "500"}
        color={accent ? "$gold" : "$text2"}
        marginTop={2}
      >
        {value}
      </Text>
    </View>
  );
}

// ── Body-trend section (kept from #146) ──────────────────────────────────────
function BodyTrendSection({
  bodyTrend,
  isLoading,
  error,
  onLogWeight,
}: {
  bodyTrend: { weight: TrendData & { unit: "kg" | "lb" }; bodyFat: TrendData };
  isLoading: boolean;
  error: ApiError | null;
  onLogWeight: () => void;
}) {
  const hasData =
    bodyTrend.weight.series.length > 0 || bodyTrend.bodyFat.series.length > 0;

  return (
    <Section eyebrow="Body" title="Trend" testID="client-detail-body">
      <View gap={12}>
        <BodyTrendPresenter
          weight={bodyTrend.weight}
          bodyFat={bodyTrend.bodyFat}
          testID="client-detail-body-trend"
        />
        {!isLoading && !error && !hasData ? (
          <Text fontSize={13} color="$text3" testID="client-detail-body-empty">
            No measurements in the last 30 days — log a weight to start the
            trend.
          </Text>
        ) : null}
        <Btn
          variant="soft"
          tone="trainer"
          icon={<IconPlus size={16} color={toneHex("trainer").ink} />}
          onPress={onLogWeight}
          testID="client-detail-log-weight"
        >
          Log weight
        </Btn>
      </View>
    </Section>
  );
}

// ── TargetsCard ──────────────────────────────────────────────────────────────
function TargetsCard({
  calorieHit,
  habits,
  onEditCalories,
  onManageHabits,
}: {
  calorieHit: CalorieHitModule | null;
  habits: HabitsModule | null;
  onEditCalories: () => void;
  onManageHabits: () => void;
}) {
  // The client's daily targets = their configured habits, plus the calorie
  // target (the one manually-set numeric target). Protein / workouts / volume
  // tiles were removed — they were never populated (always "—") and read as
  // noise. "Edit all" edits the habit set; the calorie target has its own
  // inline edit (it's set via the nutrition-target sheet, not habit setup).
  const habitRows = habits?.habits ?? [];
  const kcal = calorieHit?.targetKcal;

  return (
    <Card pad={0} radius={16} testID="client-detail-targets">
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        padding={16}
        paddingBottom={12}
      >
        <Text
          fontFamily="$display"
          fontWeight="700"
          fontSize={18}
          color="$text"
        >
          Targets
        </Text>
        <Pressable
          onPress={onManageHabits}
          accessibilityRole="button"
          accessibilityLabel="Edit all targets"
          testID="client-detail-targets-edit"
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <Text
            fontFamily="$display"
            fontSize={12}
            fontWeight="500"
            color="$primary"
          >
            Edit all
          </Text>
        </Pressable>
      </View>

      {/* Calorie target — the one manually-set numeric target, edited via the
          nutrition-target sheet (own pencil), not habit setup. */}
      <Pressable
        onPress={onEditCalories}
        accessibilityRole="button"
        accessibilityLabel="Edit calorie target"
        testID="client-detail-target-calories"
        style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
      >
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="space-between"
          paddingHorizontal={16}
          paddingVertical={12}
          borderTopWidth={1}
          borderColor="$border"
        >
          <View>
            <Text
              fontFamily="$display"
              fontSize={10.5}
              fontWeight="600"
              letterSpacing={1.7}
              textTransform="uppercase"
              color="$text3"
            >
              Calories
            </Text>
            <View
              flexDirection="row"
              alignItems="baseline"
              gap={4}
              marginTop={2}
            >
              <Text
                fontFamily="$mono"
                fontSize={22}
                fontWeight="700"
                color={toneHex("gold").base}
              >
                {kcal != null ? String(kcal) : "—"}
              </Text>
              <Text fontFamily="$mono" fontSize={10.5} color="$text3">
                kcal / day
              </Text>
            </View>
          </View>
          <IconEdit size={15} color="#8A8A98" />
        </View>
      </Pressable>

      {/* Daily habits — the client's other targets (from habit setup). */}
      {habitRows.length > 0 ? (
        habitRows.map((h) => (
          <View
            key={h.goalId}
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
            paddingHorizontal={16}
            paddingVertical={10}
            borderTopWidth={1}
            borderColor="$border"
            testID={`client-detail-target-habit-${h.goalId}`}
          >
            <View flexDirection="row" alignItems="center" gap={6} flex={1}>
              <Text
                fontFamily="$display"
                fontSize={13}
                fontWeight="500"
                color="$text"
              >
                {h.label}
              </Text>
              {h.targetValue > 0 ? (
                <Text fontFamily="$mono" fontSize={11} color="$text3">
                  {h.targetValue}
                  {h.unit ? ` ${h.unit}` : ""}
                </Text>
              ) : null}
            </View>
            <Pill tone={h.met ? "success" : "neutral"} size="xs">
              {h.met ? "On track" : `${Math.round((h.pct ?? 0) * 100)}%`}
            </Pill>
          </View>
        ))
      ) : (
        <View
          paddingHorizontal={16}
          paddingVertical={12}
          borderTopWidth={1}
          borderColor="$border"
        >
          <Text
            fontFamily="$body"
            fontSize={12.5}
            color="$text3"
            testID="client-detail-targets-empty"
          >
            No daily habits set — tap Edit all to set this client&rsquo;s
            habits.
          </Text>
        </View>
      )}
    </Card>
  );
}

// ── AdherenceBreakdown ───────────────────────────────────────────────────────
function AdherenceBreakdown({
  adherence,
}: {
  adherence: AdherenceModule | null;
}) {
  const overall = adherence?.overall ?? null;
  const band = adherence?.band ?? null;
  const categories = adherence?.categories ?? [];

  return (
    <Card pad={0} radius={16} testID="client-detail-adherence">
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        padding={16}
      >
        <View flexDirection="row" alignItems="center" gap={6}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            color="$text"
          >
            Adherence
          </Text>
          <IconInfo size={13} color="#8A8A98" />
        </View>
        {overall != null && band != null ? (
          <View flexDirection="row" alignItems="baseline" gap={6}>
            <Text
              fontFamily="$mono"
              fontSize={22}
              fontWeight="700"
              color={toneHex(BAND_TONE[band]).base}
              testID="client-detail-adherence-overall"
            >
              {overall}%
            </Text>
            <Pill tone={BAND_TONE[band]} size="xs">
              {BAND_LABEL[band]}
            </Pill>
          </View>
        ) : (
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            testID="client-detail-adherence-empty"
          >
            Not enough data yet
          </Text>
        )}
      </View>

      {categories.map((cat) => (
        <View
          key={cat.label}
          padding={16}
          paddingVertical={10}
          borderTopWidth={1}
          borderColor="$border"
          testID={`client-detail-adherence-cat-${slug(cat.label)}`}
        >
          <View
            flexDirection="row"
            alignItems="center"
            justifyContent="space-between"
            marginBottom={6}
          >
            <View flex={1}>
              <Text
                fontFamily="$display"
                fontSize={13}
                fontWeight="500"
                color={cat.available ? "$text" : "$text3"}
              >
                {cat.label}
              </Text>
              <Text fontFamily="$body" fontSize={11} color="$text3">
                {cat.sub}
              </Text>
            </View>
            <Text
              fontFamily="$mono"
              fontSize={13}
              fontWeight="600"
              color={cat.available ? "$text2" : "$text3"}
            >
              {cat.available && cat.pct != null ? `${cat.pct}%` : "—"}
            </Text>
          </View>
          {cat.available && cat.pct != null ? (
            <Bar
              pct={cat.pct / 100}
              color={toneHex("primary").base}
              height={4}
            />
          ) : null}
        </View>
      ))}
    </Card>
  );
}

// ── ProgrammeSection (keeps the #166 block) ──────────────────────────────────
function ProgrammeSection({
  activeProgramme,
  onOpenProgramme,
  onAssignProgramme,
  onAssignWorkout,
}: {
  activeProgramme: ActiveProgramme | null;
  onOpenProgramme: () => void;
  onAssignProgramme: () => void;
  onAssignWorkout: () => void;
}) {
  return (
    <View gap={16}>
      <Section
        eyebrow="Programme"
        title="Training plan"
        testID="client-detail-programme"
      >
        {activeProgramme ? (
          <View gap={12}>
            <ProgrammeCard
              programName={activeProgramme.name}
              week={activeProgramme.week}
              totalWeeks={activeProgramme.totalWeeks}
              accent="trainer"
              onPress={onOpenProgramme}
              testID="client-detail-programme-card"
            />
            <Btn
              variant="ghost"
              tone="trainer"
              onPress={onAssignWorkout}
              testID="client-detail-assign-workout"
            >
              Assign a one-off workout
            </Btn>
          </View>
        ) : (
          <View gap={10}>
            <Text fontSize={13} color="$text3">
              No active programme — assign one to schedule this client&rsquo;s
              training.
            </Text>
            <Btn
              variant="soft"
              tone="trainer"
              onPress={onAssignProgramme}
              testID="client-detail-assign-programme"
            >
              Assign programme
            </Btn>
            <Btn
              variant="ghost"
              tone="trainer"
              onPress={onAssignWorkout}
              testID="client-detail-assign-workout"
            >
              Assign a one-off workout
            </Btn>
          </View>
        )}
      </Section>
    </View>
  );
}

// ── CoachNotesCard (Phase 12) ────────────────────────────────────────────────
function CoachNotesCard({
  notes,
  onAddNote,
  onEditNote,
}: {
  notes: ClientDetail["notes"];
  onAddNote: () => void;
  onEditNote: (note: ClientDetail["notes"][number]) => void;
}) {
  return (
    <Card pad={16} radius={16} testID="client-detail-notes">
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        marginBottom={10}
      >
        <View flexDirection="row" alignItems="center" gap={8}>
          <IconNote size={15} color="#8A8A98" />
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={18}
            color="$text"
          >
            Notes
          </Text>
          <Pill tone="neutral" size="xs">
            Private
          </Pill>
        </View>
        <IconBtn
          icon={<IconPlus size={14} strokeWidth={2.5} />}
          tone="ghost"
          size={28}
          onPress={onAddNote}
          accessibilityLabel="Add note"
          testID="client-detail-notes-add"
        />
      </View>

      {notes.length === 0 ? (
        <Text
          fontFamily="$body"
          fontSize={12.5}
          color="$text3"
          testID="client-detail-notes-empty"
        >
          No notes yet.
        </Text>
      ) : (
        <View gap={8}>
          {notes.map((n) => (
            <Pressable
              key={n.id}
              onPress={() => onEditNote(n)}
              testID={`client-detail-note-${n.id}`}
              accessibilityLabel="Edit note"
              style={{
                padding: 12,
                backgroundColor: "#1A1D29",
                borderRadius: 10,
                borderWidth: 1,
                borderColor: "#232735",
              }}
            >
              <Text
                fontFamily="$display"
                fontSize={9.5}
                fontWeight="600"
                letterSpacing={0.95}
                textTransform="uppercase"
                color="$text3"
                marginBottom={3}
              >
                {shortDate(n.createdAt)}
              </Text>
              {n.title ? (
                <Text
                  fontFamily="$display"
                  fontSize={13}
                  fontWeight="600"
                  color="$text"
                  marginBottom={2}
                >
                  {n.title}
                </Text>
              ) : null}
              <Text
                fontFamily="$body"
                fontSize={12.5}
                lineHeight={18}
                color="$text2"
              >
                {n.content}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

// ── helpers ──────────────────────────────────────────────────────────────────
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/** Missed = planned − completed this week, when both are known and positive. */
function missedCount(detail: ClientDetail | null): number | null {
  const tw = detail?.thisWeek;
  if (!tw || tw.workoutsPlanned == null) return null;
  const missed = tw.workoutsPlanned - tw.workoutsCompleted;
  return missed > 0 ? missed : 0;
}

function weightText(
  kg: number | null,
  unit: string | null,
  weightUnit: WeightUnit,
): string {
  if (kg == null) return "—";
  const u = unit ?? "kg";
  // The goal axis is stored in kg; show it in the viewer's unit (PER-98).
  if (u === "kg") return `${weightInUnit(kg, weightUnit)} ${weightUnit}`;
  return `${kg} ${u}`;
}

function shortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function slug(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
