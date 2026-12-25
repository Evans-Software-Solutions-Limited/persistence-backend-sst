import { HeaderIconButton } from "@/ui/components/foundation/HeaderBar";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { useRef, type ReactNode } from "react";
import {
  RefreshControl,
  ScrollView,
  type ScrollViewInstance,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text, View } from "@tamagui/core";
import { IconCalendar, IconChevronD, IconMessage } from "@/ui/components/icons";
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
import { tabBarHeight } from "@/ui/navigation/tabBarGeometry";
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
import { useT } from "@/ui/hooks/useT";
import { themed, usePalette } from "@/ui/theme/ColourMode";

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
  const t = useT();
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
    t("coach:words.yourClientStart");
  // PER-185: with the tab bar pinned, the footer and the scroll's end clear it.
  const barHeight = props.bottomBar ? tabBarHeight(insets.bottom) : 0;
  const scrollEnd = props.bottomBar ? barHeight + BAR_SCROLL_GAP : 100;
  // PER-185: the tabs mount their sheets in place, inside the scroll, so the
  // pinned bar (drawn after it) would paint over an open sheet's footer and
  // still take taps. While any sheet in here is open, the bar stands down.
  const sheets = useSheetPresenceHost();

  if (isLoading && detail === null) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coach:calendar.client")}
        onBack={onBack}
        backLabel={t("coach:clientPage.back")}
        backTestID="client-detail-back"
        testID="client-detail-loader"
      >
        <View flex={1} alignItems="center" justifyContent="center">
          <PLogoDrawLoader />
        </View>
        {props.bottomBar}
      </ScreenShell>
    );
  }
  if (error && detail === null) {
    return (
      <ScreenShell
        template="pushed"
        title={t("coach:calendar.client")}
        onBack={onBack}
        backLabel={t("coach:clientPage.back")}
        backTestID="client-detail-back"
        testID="client-detail-error-state"
      >
        <ErrorState
          message={t("coach:clientPage.failed")}
          onRetry={onRefresh}
        />
        {props.bottomBar}
      </ScreenShell>
    );
  }

  const messageName = (
    detail?.client.name?.trim() ||
    clientName?.trim() ||
    t("coach:clients.newClient")
  ).split(/\s+/)[0];

  return (
    <SheetPresenceContext.Provider value={sheets.register}>
      <ScreenShell
        template="pushed"
        title={t("coach:calendar.client")}
        onBack={onBack}
        backLabel={t("coach:clientPage.back")}
        backTestID="client-detail-back"
        action={
          <>
            {!props.tabBody && props.onSchedule ? (
              <HeaderIconButton
                icon={IconCalendar}
                label={t("coach:quick.schedule")}
                onPress={props.onSchedule}
                testID="client-detail-schedule"
              />
            ) : null}
            <HeaderIconButton
              icon={IconMessage}
              label={t("coach:clientPage.message", { name: messageName })}
              onPress={() => props.onMessage?.()}
              testID="client-detail-message"
            />
            {!props.tabBody ? (
              <HeaderIconButton
                icon={IconChevronD}
                label={t("coach:clientPage.more")}
                onPress={onRemoveClient}
                testID="client-detail-more"
              />
            ) : null}
          </>
        }
        testID="client-detail"
      >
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
                  title={t("coach:adherence.thisWeek")}
                  ticket="PER-127"
                  content={slots.thisWeek}
                />

                <FrameSlot
                  id="ai-summary"
                  title={t("coach:summary.title")}
                  ticket="PER-128"
                  content={slots.aiSummary}
                />

                {props.firstWeek ? (
                  slots.soFar
                ) : (
                  <>
                    <FrameSlot
                      id="last-7-days"
                      title={t("coach:week.trainingTitle")}
                      content={slots.lastSevenDays}
                    />

                    <FrameSlot
                      id="muscles"
                      title={t("coach:muscles.title")}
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
                      title={t("coach:adherence.weeklyCheckIn")}
                      content={slots.checkIn}
                    />

                    <FrameSlot
                      id="photos"
                      title={t("coach:photos.photos")}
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
      </ScreenShell>
    </SheetPresenceContext.Provider>
  );
}

/** Room under the last row for the pinned tab footer (48pt + gaps). */
const FOOTER_SPACE = 72;

/** Room between the last row and the tab bar: P stands 28 above it (PER-242). */
const BAR_SCROLL_GAP = 40;

/** Room between the tab footer (C3.8b) and the bar, clear of P (PER-242). */
const BAR_FOOTER_GAP = 40;

// ── ClientHeader ────────────────────────────────────────────────────────────

/** PER-189: the canvas' client avatar: violet tint, 2pt violet ring. */
function ClientAvatar(p: { initials: string; size: number }) {
  const { wash } = usePalette();
  return (
    <View
      width={p.size}
      height={p.size}
      borderRadius={9999}
      backgroundColor={wash("accentTrainer", 0.16)}
      borderWidth={2}
      borderColor="$accentTrainerLine"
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

const usePillTones = themed(
  ({
    color,
    line,
    pick,
    wash,
  }): Record<HeaderPill["tone"], { bg: string; fg: string }> => ({
    success: { bg: wash("success", 0.12), fg: color.$successText },
    neutral: { bg: line(0.06), fg: color.$text2 },
    trainer: {
      bg: wash("accentTrainer", 0.14),
      fg: color.$accentTrainerBright,
    },
    info: { bg: wash("info", 0.12), fg: pick("#93C5FD", color.$infoText) },
  }),
);

function HeaderPillView({ pill }: { pill: HeaderPill }) {
  const t = usePillTones()[pill.tone];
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
}: {
  detail: ClientDetail | null;
  fallbackName: string | null;
  view: ClientHeaderView;
  compact: boolean;
}) {
  const t = useT();
  // QA-15 (device-QA batch, BRIEF-7): a `??` chain doesn't catch an empty
  // string (onboarding may not have set a name yet), so fall back explicitly
  // — mirrors ClientRow's "New client" fallback.
  const name =
    detail?.client.name?.trim() ||
    fallbackName?.trim() ||
    t("coach:clients.newClient");
  // Same empty-string guard as `name`: `??` would let a stored "" through and
  // render a blank avatar (QA-15).
  const initials =
    detail?.client.initials?.trim() ||
    (fallbackName ? initialsOf(fallbackName) : "") ||
    "?";

  return (
    <View
      paddingTop={16}
      testID={compact ? "client-header-compact" : "client-header-full"}
    >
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
