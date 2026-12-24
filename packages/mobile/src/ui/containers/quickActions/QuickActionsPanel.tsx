import { sessionDisplayName } from "@/domain/services/sessionService";
import { t } from "@persistence/i18n";
import { router, useSegments } from "expo-router";
import {
  memo,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import { firstNameOf } from "@/domain/services/chat.service";
import { useUserMode } from "@/state/user-mode";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import { useAuth } from "@/ui/hooks/useAuth";
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";
import { useLanguage } from "@/ui/hooks/useT";
import { useStartWorkout } from "@/ui/hooks/useStartWorkout";
import { useWorkoutLastUsed } from "@/ui/hooks/useWorkoutLastUsed";
import type { RunningWorkout } from "@/ui/hooks/useRunningWorkout";
import { COACH_TAB_HREFS, showsCoachTabBar } from "@/ui/navigation/coachTabs";
import {
  QuickActionsPanelPresenter,
  type QuickActionsRunning,
} from "@/ui/presenters/quickActions/QuickActionsPanelPresenter";
import type { QuickActionRow } from "@/ui/presenters/quickActions/QuickActionsRow";
import {
  openLibraryWorkouts,
  useAthleteQuickActions,
} from "./useAthleteQuickActions";
import { useCoachQuickActions } from "./useCoachQuickActions";
import { useQuickWorkouts } from "./useQuickWorkouts";

/** What the panel shows: the actions, or the workouts to start one from. */
export type QuickActionsPage = "actions" | "workouts";

/**
 * How long the workouts ignore a start after they appear, or a refresh moves
 * them. A tap starts one at once, and may have been meant for what was there.
 */
export const DOUBLE_TAP_MS = 350;

export type QuickActionsPanelProps = {
  mode: TabBarMode;
  running: RunningWorkout | null;
  maxHeight: number;
  /** The lit tab, so a mode switch lands on its equivalent. */
  activeTab: string;
  page: QuickActionsPage;
  onPage: (page: QuickActionsPage) => void;
  onClose: () => void;
};

/** The block for the session in progress: yours, or the one you log for a client. */
export function runningBlock(
  running: RunningWorkout,
  onOpen: () => void,
): QuickActionsRunning {
  const { client, elapsed, exercisesDone, exercisesTotal } = running;
  const name = sessionDisplayName(running.name);
  if (client) {
    const clientName = client.name.trim();
    return {
      eyebrow: t("train:quickActions.inSession"),
      title: clientName ? `${clientName} · ${name}` : name,
      elapsed,
      detail: clientName
        ? t("train:quickActions.loggingFor", { name: firstNameOf(clientName) })
        : t("train:quickActions.loggingForClient"),
      button: t("train:quickActions.openSession"),
      onOpen,
    };
  }
  return {
    eyebrow: t("train:quickActions.inProgress"),
    title: name,
    elapsed,
    detail: t("train:quickActions.progress", {
      done: exercisesDone,
      count: exercisesTotal,
    }),
    button: t("train:quickActions.openWorkout"),
    note: t("train:quickActions.finishNote"),
    onOpen,
  };
}

type PanelView = Omit<
  ComponentProps<typeof QuickActionsPanelPresenter>,
  "open"
>;
type ReadsProps = QuickActionsPanelProps & {
  onView: (view: PanelView) => void;
};

/**
 * Every action closes the panel first, so it's gone when you come back. Only
 * the first counts: a second tap can land before the panel has gone.
 */
function useClosing(onClose: () => void) {
  const acted = useRef(false);
  return (action: () => void) => () => {
    if (acted.current) return;
    acted.current = true;
    onClose();
    action();
  };
}

/** Hands on what the panel shows. Draws nothing itself. */
function Panel({
  rows,
  onSwitchMode,
  onView,
  ...p
}: ReadsProps & {
  rows: QuickActionRow[];
  onSwitchMode?: () => void;
}) {
  const closing = useClosing(p.onClose);
  // `runningBlock` reads the language on screen.
  useLanguage();
  const { running } = p;
  const view: PanelView = {
    mode: p.mode,
    maxHeight: p.maxHeight,
    running: running
      ? runningBlock(
          running,
          closing(() =>
            router.push(
              `/(app)/session?sessionId=${running.sessionId}` as never,
            ),
          ),
        )
      : null,
    rows: rows.map((row) =>
      row.staysOpen ? row : { ...row, onPress: closing(row.onPress) },
    ),
    modeSwitch: onSwitchMode && {
      to: p.mode === "coach" ? "athlete" : "coach",
      onPress: closing(onSwitchMode),
    },
  };
  // Every render, before paint: the panel is never a frame behind its reads.
  useLayoutEffect(() => onView(view));
  return null;
}

/** The saved workouts, in place of the actions. */
function WorkoutsPanel({
  lastUsed,
  onView,
  ...p
}: ReadsProps & { lastUsed: ReadonlyMap<string, number> }) {
  const closing = useClosing(p.onClose);
  const shownAt = useRef<number | null>(null);
  const shownRows = useRef<string | null>(null);
  const settled = (action: () => void) => () => {
    if (Date.now() - (shownAt.current ?? Infinity) >= DOUBLE_TAP_MS) action();
  };
  const start = useStartWorkout();
  // Until it's ready the actions stay up, rather than flash a loader.
  const { ready, onCreate, ...workouts } = useQuickWorkouts(lastUsed);
  const view: PanelView = {
    mode: p.mode,
    maxHeight: p.maxHeight,
    running: null,
    rows: [],
    workouts: {
      ...workouts,
      rows: workouts.rows.map((row) => ({
        ...row,
        onPress: settled(closing(() => start(row.id))),
      })),
      onCreate: onCreate && settled(closing(onCreate)),
      onSeeAll: settled(closing(openLibraryWorkouts)),
      onBack: () => p.onPage("actions"),
    },
  };
  useLayoutEffect(() => {
    if (!ready) return;
    // Only what moves counts, so a refresh with nothing new blocks no tap.
    const rows = [workouts.state, ...workouts.rows.map((r) => r.id)].join();
    if (shownRows.current !== rows) {
      shownRows.current = rows;
      shownAt.current = Date.now();
    }
    onView(view);
  });
  return null;
}

const notShown = () => {};

function AthletePanel(p: ReadsProps) {
  const userId = useAuth().session?.userId ?? null;
  const onWorkouts = p.page === "workouts";
  const lastUsed = useWorkoutLastUsed(userId, onWorkouts);
  return (
    <>
      {/* Stays, so that going back finds its lines already read. */}
      <AthleteActions {...p} onView={onWorkouts ? notShown : p.onView} />
      {onWorkouts ? <WorkoutsPanel {...p} lastUsed={lastUsed} /> : null}
    </>
  );
}

function AthleteActions(p: ReadsProps) {
  const { switchMode } = useModeSwitch();
  const coaches = useUserMode((s) => s.isTrainerEligible);
  return (
    <Panel
      {...p}
      rows={useAthleteQuickActions(p.running !== null, () =>
        p.onPage("workouts"),
      )}
      onSwitchMode={
        coaches ? () => void switchMode("coach", p.activeTab) : undefined
      }
    />
  );
}

function CoachPanel(p: ReadsProps) {
  const { switchMode } = useModeSwitch();
  const onClientScreen = showsCoachTabBar(useSegments() as readonly string[]);
  const toAthleteMode = () => {
    // The client screen sits over the tabs: leave it first, or the switch
    // would open a second set of tabs on top of it.
    if (onClientScreen) router.dismissTo(COACH_TAB_HREFS.clients as never);
    void switchMode("athlete", p.activeTab);
  };
  return (
    <Panel
      {...p}
      rows={useCoachQuickActions(p.running !== null)}
      onSwitchMode={toAthleteMode}
    />
  );
}

// memo: showing what they read must not run them again.
const Reads = memo(function Reads(p: ReadsProps) {
  return p.mode === "coach" ? <CoachPanel {...p} /> : <AthletePanel {...p} />;
});

/**
 * What P opens. Its reads run only while it is open: as it leaves, it keeps
 * showing the last thing they said, even if the mode has changed.
 */
export function QuickActionsPanel({
  open,
  ...p
}: QuickActionsPanelProps & { open: boolean }) {
  const [shown, setShown] = useState<{
    opening: number;
    view: PanelView;
  } | null>(null);
  // Opened again while it was leaving, it starts afresh: showing the actions
  // then isn't going back to them.
  const opening = useRef(0);
  const wasOpen = useRef(false);
  if (open && !wasOpen.current) opening.current += 1;
  wasOpen.current = open;
  const onView = useCallback(
    (view: PanelView) => setShown({ opening: opening.current, view }),
    [],
  );
  return (
    <>
      {open ? <Reads {...p} onView={onView} /> : null}
      {shown ? (
        <QuickActionsPanelPresenter
          key={shown.opening}
          {...shown.view}
          open={open}
        />
      ) : null}
    </>
  );
}
