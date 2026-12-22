import { useRef, type ReactNode } from "react";
import {
  RefreshControl,
  ScrollView,
  Pressable,
  type ScrollViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import {
  IconCalendar,
  IconChevronD,
  IconChevronL,
  IconMessage,
} from "@/ui/components/icons";
import {
  clientHeaderView,
  type ClientHeaderView,
  type HeaderPill,
} from "@/domain/services/coachClientHeader.service";
import { ErrorState, PLogoDrawLoader } from "@/ui/components";
import type { ApiError } from "@/shared/errors";
import type { ClientDetail } from "@/domain/models/clientDetail";
import type { ActiveProgramme } from "@/domain/models/progress";
import type {
  PlanLineView,
  WeightView,
} from "@/domain/services/coachClientOverview.service";
import { FrameSlot } from "@/ui/presenters/coach/FrameSlot";
import { coachTabBarHeight } from "@/ui/navigation/coachTabs";
import {
  SheetPresenceContext,
  useSheetPresenceHost,
} from "@/ui/components/foundation/SheetPresence";
import {
  NotesRow,
  NutritionRow,
  PlanLine,
  QuickActionsRow,
  WeightRow,
} from "@/ui/presenters/coach/ClientOverviewRowsPresenter";

/**
 * <ClientDetailPresenter> — the Client Detail screen (M8 Coach Phase 5).
 *
 * PER-190: the Overview is the canvas (C3b, C3c; C10n in the first week),
 * one column:
 *
 *   ClientHeader → tab strip → plan line ("2 plans") → quick actions →
 *   [This week · PER-127] → [AI summary · PER-128] → [Last 7 days] →
 *   [Muscles · PER-142] → Nutrition → Weight → [Weekly check-in] → [Photos].
 *
 * In the client's first week (no AI summary yet, C10n): plan line, quick
 * actions, This week, the AI summary's first-week line, then [So far].
 *
 * Bracketed sections are `overviewSlots` (dashed placeholders until filled).
 * The older cards that aren't on the canvas are gone: the glowing Current
 * programme card, the Programme / Training plan section, Upcoming sessions,
 * Primary goal, the Body trend charts, Targets and the Notes card. Their
 * actions keep a way in: Weight "Log", the Notes row, Goals (edit) and Swap
 * on Training's single workouts.
 *
 * Adherence is shown per area, never as one blended score (PER-171). Pure
 * presentational; cache-first (blocking loader/error only when there's
 * nothing at all). All actions are lifted to the container.
 */

export type ClientDetailProps = {
  /** The aggregate payload, or null before the first fetch resolves. */
  detail: ClientDetail | null;
  /** Fallback header name (from route params) before the aggregate lands. */
  clientName: string | null;
  /** The client's live programme, or null (specs/19-programs AC 4.5). */
  activeProgramme: ActiveProgramme | null;
  /** PER-190: the plan line (C3b), live programme and the other plans. */
  planLine: PlanLineView;
  /** PER-190: the Weight row (C3c), from the body trend and goal weight. */
  weight: WeightView;
  /** PER-190: the client's first week (C10n): no summary yet, "So far". */
  firstWeek?: boolean;
  /** True until the first aggregate/trend fetch resolves. */
  isLoading: boolean;
  isRefreshing: boolean;
  error: ApiError | null;
  onRefresh: () => void;
  onBack: () => void;
  /** QuickActionsRow — Assign → AssignWorkoutSheet. */
  onAssignWorkout: () => void;
  /** QuickActionsRow — Macros → EditNutritionTargetsSheet. */
  onEditTargets: () => void;
  /** QuickActionsRow — Goals → AssignGoalSheet (edit the goal, or create). */
  onAssignGoal: () => void;
  /** Weight row "Log" → Log weight on the client's behalf. */
  onLogWeight?: () => void;
  /** Notes row "Add" → the coach-note sheet (create). */
  onAddNote?: () => void;
  /** Notes row, the latest note → the coach-note sheet (edit/delete). */
  onEditNote?: (note: ClientDetail["notes"][number]) => void;
  /** QuickActionsRow — Brief → SendBriefSheet (M17 Send brief). */
  onSendBrief: () => void;
  /** Plan line with no programme → the assign-programme sheet. */
  onAssignProgramme: () => void;
  /**
   * PER-189: the header's meta line, compact line and pills (C3b, C3.xb),
   * worked out by the container. Without it the header reads them from
   * `detail` and `activeProgramme` alone.
   */
  header?: ClientHeaderView;
  /**
   * The header "More" chevron → the destructive Remove-client confirm (spec 25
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
   * the C3 frame below.
   */
  tabBody?: ReactNode;
  /** PER-151: sections other tickets put on the C3 Overview. */
  overviewSlots?: ClientOverviewSlots;
  /** A section link (or "2 plans") opens one of the client's tabs. */
  onOpenTab?: (tab: OverviewLinkTab) => void;
  /** PER-144: the header calendar button opens the C4c schedule sheet. */
  onSchedule?: () => void;
  /**
   * PER-213: actions pinned to the bottom of the screen for the open tab
   * (C3.8b Notes: "Add note" and "Send brief"), over the scroll.
   */
  tabFooter?: ReactNode;
  /**
   * PER-185 (C3b, C3.xb): the coach tab bar, pinned to the bottom on every
   * tab, loading and error included. The tab footer and the end of the
   * scroll sit above it.
   */
  bottomBar?: ReactNode;
};

/** The tabs an Overview section links to. */
export type OverviewLinkTab =
  | "training"
  | "nutrition"
  | "body"
  | "check-ins"
  | "photos";

/**
 * PER-151: what other tickets put on the client's Overview (C3, K2b, C3b–c).
 * Every slot is optional. An empty slot shows a dashed placeholder naming
 * its ticket. A filled slot replaces the placeholder, heading included.
 */
export type ClientOverviewSlots = {
  /** PER-127: the "This week" band, per area (C10f). */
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
  /** PER-190 (C10n): the first week's forms and workouts. */
  soFar?: ReactNode;
};

export function ClientDetailPresenter(props: ClientDetailProps) {
  const {
    detail,
    clientName,
    activeProgramme,
    isLoading,
    isRefreshing,
    error,
    onRefresh,
    onBack,
    onRemoveClient,
  } = props;

  const insets = useSafeAreaInsets();
  const slots = props.overviewSlots ?? {};
  const scrollRef = useRef<ScrollViewInstance>(null);
  const { onOpenTab } = props;
  // A section link sits far down the Overview. Without this the new tab
  // opens at the old offset, header off-screen. The tab strip keeps its
  // offset: it sits under the header, so the coach is already near the top.
  const openTab = (tab: OverviewLinkTab) => {
    if (!onOpenTab) return;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    onOpenTab(tab);
  };
  const clientFirst =
    (detail?.client.name ?? clientName)?.trim().split(/\s+/)[0] ||
    "Your client";
  // PER-185: with the tab bar pinned, the footer and the scroll's end clear it.
  const barHeight = props.bottomBar ? coachTabBarHeight(insets.bottom) : 0;
  const scrollEnd = props.bottomBar ? barHeight + BAR_SCROLL_GAP : 100;
  // PER-185: the tabs mount their sheets in place, inside the scroll, so the
  // pinned bar (drawn after it) would paint over an open sheet's footer and
  // still take taps. While any sheet in here is open, the bar stands down.
  const sheets = useSheetPresenceHost();

  if (isLoading && detail === null) {
    return (
      <View
        flex={1}
        alignItems="center"
        justifyContent="center"
        testID="client-detail-loader"
      >
        <PLogoDrawLoader />
        {props.bottomBar}
      </View>
    );
  }
  if (error && detail === null) {
    return (
      <View flex={1} testID="client-detail-error-state">
        <ErrorState message="Couldn't load this client." onRetry={onRefresh} />
        {props.bottomBar}
      </View>
    );
  }

  return (
    <SheetPresenceContext.Provider value={sheets.register}>
      <View flex={1} paddingTop={insets.top} testID="client-detail">
        <ScrollView
          ref={scrollRef}
          testID="client-detail-scroll"
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingBottom: props.tabFooter
              ? scrollEnd + FOOTER_SPACE
              : scrollEnd,
          }}
          refreshControl={
            <RefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />
          }
        >
          <ClientHeader
            detail={detail}
            fallbackName={clientName}
            view={
              props.header ??
              clientHeaderView({
                ageYears: detail?.client.ageYears ?? null,
                heightCm: detail?.client.heightCm ?? null,
                trend: [],
                fallbackWeightKg: detail?.goal?.weight.nowKg ?? null,
                unit: "kg",
                lastSeenAt: null,
                thisWeek: detail?.thisWeek ?? null,
                programme: activeProgramme,
                delivery: null,
                sharing: detail?.sharing,
                now: new Date(),
              })
            }
            // PER-189: the compact header on every tab but Overview.
            compact={!!props.tabBody}
            onBack={onBack}
            onRemoveClient={onRemoveClient}
            onMessage={props.onMessage}
            onSchedule={props.onSchedule}
          />
          {props.tabStrip}

          {props.tabBody ? (
            props.tabBody
          ) : (
            <View paddingHorizontal={16} testID="client-overview">
              <PlanLine
                view={props.planLine}
                onOpenPlans={() => openTab("training")}
                onAssignProgramme={props.onAssignProgramme}
              />

              <View marginTop={12} marginBottom={16}>
                <QuickActionsRow
                  onAssignWorkout={props.onAssignWorkout}
                  onEditTargets={props.onEditTargets}
                  onAssignGoal={props.onAssignGoal}
                  onSendBrief={props.onSendBrief}
                />
              </View>

              <View gap={20}>
                <FrameSlot
                  id="this-week"
                  title="This week"
                  ticket="PER-127"
                  content={slots.thisWeek}
                />

                <FrameSlot
                  id="ai-summary"
                  title="AI weekly summary"
                  ticket="PER-128"
                  content={slots.aiSummary}
                />

                {props.firstWeek ? (
                  slots.soFar
                ) : (
                  <>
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

                    <NutritionRow
                      calories={detail?.last7Days?.calories ?? null}
                      clientFirst={clientFirst}
                      onOpenNutrition={() => openTab("nutrition")}
                    />

                    <WeightRow
                      view={props.weight}
                      clientFirst={clientFirst}
                      onOpenBody={() => openTab("body")}
                      onLog={props.onLogWeight}
                    />

                    <FrameSlot
                      id="check-in"
                      title="Weekly check-in"
                      content={slots.checkIn}
                    />

                    <FrameSlot
                      id="photos"
                      title="Photos"
                      content={slots.photos}
                    />
                  </>
                )}

                {props.onAddNote && props.onEditNote ? (
                  <NotesRow
                    notes={detail?.notes ?? []}
                    onAdd={props.onAddNote}
                    onEdit={props.onEditNote}
                  />
                ) : null}
              </View>
            </View>
          )}
        </ScrollView>
        {props.tabFooter ? (
          <View
            position="absolute"
            left={20}
            right={20}
            bottom={
              props.bottomBar ? barHeight + BAR_FOOTER_GAP : insets.bottom + 12
            }
            testID="client-detail-tab-footer"
          >
            {props.tabFooter}
          </View>
        ) : null}
        {sheets.anyOpen ? null : props.bottomBar}
      </View>
    </SheetPresenceContext.Provider>
  );
}

/** Room under the last row for the pinned tab footer (48pt + gaps). */
const FOOTER_SPACE = 72;

/** PER-185: room between the last row and the top of the tab bar. */
const BAR_SCROLL_GAP = 32;

/**
 * PER-185: room between the tab footer and the bar (C3.8b). Clears the
 * bar's COACH tag, which rides 10pt above its top edge.
 */
const BAR_FOOTER_GAP = 24;

// ── ClientHeader ────────────────────────────────────────────────────────────

/** PER-189: the canvas' 44pt round header button (`.ibtn`). */
function HeaderBtn(p: {
  icon: ReactNode;
  label: string;
  testID: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      onPress={p.onPress}
      accessibilityRole="button"
      accessibilityLabel={p.label}
      testID={p.testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
    >
      <View
        width={44}
        height={44}
        borderRadius={9999}
        backgroundColor="rgba(255,255,255,0.06)"
        borderWidth={1}
        borderColor="rgba(255,255,255,0.08)"
        alignItems="center"
        justifyContent="center"
      >
        {p.icon}
      </View>
    </Pressable>
  );
}

/** PER-189: the canvas' client avatar: violet tint, 2pt violet ring. */
function ClientAvatar(p: { initials: string; size: number }) {
  return (
    <View
      width={p.size}
      height={p.size}
      borderRadius={9999}
      backgroundColor="rgba(167,139,250,0.16)"
      borderWidth={2}
      borderColor="$accentTrainer"
      alignItems="center"
      justifyContent="center"
      flexShrink={0}
      testID="client-detail-avatar"
    >
      <Text
        fontFamily="$body"
        fontWeight="700"
        fontSize={p.size >= 60 ? 19 : 13}
        color="$accentTrainerBright"
      >
        {p.initials}
      </Text>
    </View>
  );
}

const PILL_TONE: Record<HeaderPill["tone"], { bg: string; fg: string }> = {
  success: { bg: "rgba(52,211,153,0.12)", fg: "#34D399" },
  neutral: { bg: "rgba(255,255,255,0.06)", fg: "#C2C2CE" },
  trainer: { bg: "rgba(167,139,250,0.14)", fg: "#C4B5FD" },
  info: { bg: "rgba(96,165,250,0.12)", fg: "#93C5FD" },
};

function HeaderPillView({ pill }: { pill: HeaderPill }) {
  const t = PILL_TONE[pill.tone];
  return (
    <View
      height={22}
      paddingHorizontal={8}
      borderRadius={9999}
      backgroundColor={t.bg}
      justifyContent="center"
      testID={`client-detail-pill-${pill.key}`}
    >
      <Text fontFamily="$body" fontWeight="600" fontSize={11} color={t.fg}>
        {pill.text}
      </Text>
    </View>
  );
}

/**
 * PER-189: the header. Overview (C3b): back, Schedule, Message and More
 * (a chevron-down: Remove client), then a 60pt avatar, the name, the meta
 * line and the pills. Every other tab (C3.1b–C3.9b): back and Message, then
 * one compact line (40pt avatar, name, "Lean bulk · wk 6/12 · 82.4 kg").
 */
function ClientHeader({
  detail,
  fallbackName,
  view,
  compact,
  onBack,
  onRemoveClient,
  onMessage,
  onSchedule,
}: {
  detail: ClientDetail | null;
  fallbackName: string | null;
  view: ClientHeaderView;
  compact: boolean;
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
  const first = name.split(/\s+/)[0];

  return (
    <View testID={compact ? "client-header-compact" : "client-header-full"}>
      <View
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        paddingHorizontal={10}
        height={52}
      >
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Back to clients"
          testID="client-detail-back"
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <View flexDirection="row" alignItems="center" gap={2} minHeight={44}>
            <IconChevronL size={16} color="#C2C2CE" />
            <Text
              fontFamily="$body"
              fontWeight="500"
              fontSize={14}
              color="$text2"
            >
              Clients
            </Text>
          </View>
        </Pressable>
        <View flexDirection="row" gap={6}>
          {!compact && onSchedule ? (
            <HeaderBtn
              icon={<IconCalendar size={16} color="#F4F4F8" />}
              label="Schedule a session"
              testID="client-detail-schedule"
              onPress={onSchedule}
            />
          ) : null}
          <HeaderBtn
            icon={<IconMessage size={16} color="#F4F4F8" />}
            label={`Message ${first}`}
            testID="client-detail-message"
            onPress={onMessage}
          />
          {!compact ? (
            <HeaderBtn
              icon={<IconChevronD size={16} color="#F4F4F8" />}
              label="More: remove client"
              testID="client-detail-more"
              onPress={onRemoveClient}
            />
          ) : null}
        </View>
      </View>

      {compact ? (
        <View
          flexDirection="row"
          gap={12}
          alignItems="center"
          paddingHorizontal={20}
        >
          <ClientAvatar initials={initials} size={40} />
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={19}
              lineHeight={24}
              color="$text"
              numberOfLines={1}
              testID="client-detail-name"
            >
              {name}
            </Text>
            {view.compact ? (
              <Text
                fontFamily="$body"
                fontSize={12}
                color="$text3"
                numberOfLines={1}
                testID="client-detail-compact-line"
              >
                {view.compact}
              </Text>
            ) : null}
          </View>
        </View>
      ) : (
        <View
          flexDirection="row"
          gap={14}
          alignItems="center"
          paddingHorizontal={20}
        >
          <ClientAvatar initials={initials} size={60} />
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="800"
              fontSize={24}
              lineHeight={30}
              letterSpacing={-0.5}
              color="$text"
              numberOfLines={1}
              testID="client-detail-name"
            >
              {name}
            </Text>
            {view.meta ? (
              <Text
                fontFamily="$body"
                fontSize={12}
                color="$text3"
                testID="client-detail-meta"
              >
                {view.meta}
              </Text>
            ) : null}
            {view.pills.length > 0 ? (
              <View
                flexDirection="row"
                flexWrap="wrap"
                gap={6}
                marginTop={7}
                testID="client-detail-pills"
              >
                {view.pills.map((pill) => (
                  <HeaderPillView key={pill.key} pill={pill} />
                ))}
              </View>
            ) : null}
          </View>
        </View>
      )}
    </View>
  );
}

// ── helpers ──────────────────────────────────────────────────────────────────
export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
