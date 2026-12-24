import { sessionDisplayName } from "@/domain/services/sessionService";
import { t } from "@persistence/i18n";
import { router, useSegments } from "expo-router";
import { memo, useLayoutEffect, useState, type ComponentProps } from "react";
import { firstNameOf } from "@/domain/services/chat.service";
import { useUserMode } from "@/state/user-mode";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";
import { useLanguage } from "@/ui/hooks/useT";
import type { RunningWorkout } from "@/ui/hooks/useRunningWorkout";
import { COACH_TAB_HREFS, showsCoachTabBar } from "@/ui/navigation/coachTabs";
import {
  QuickActionsPanelPresenter,
  type QuickActionRow,
  type QuickActionsRunning,
} from "@/ui/presenters/quickActions/QuickActionsPanelPresenter";
import { useAthleteQuickActions } from "./useAthleteQuickActions";
import { useCoachQuickActions } from "./useCoachQuickActions";

export type QuickActionsPanelProps = {
  mode: TabBarMode;
  running: RunningWorkout | null;
  maxHeight: number;
  /** The lit tab, so a mode switch lands on its equivalent. */
  activeTab: string;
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

type PanelView = ComponentProps<typeof QuickActionsPanelPresenter>;
type ReadsProps = QuickActionsPanelProps & {
  onView: (view: PanelView) => void;
};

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
  // Every action closes the panel first, so it's gone when you come back.
  const closing = (action: () => void) => () => {
    p.onClose();
    action();
  };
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
      row.onPress ? { ...row, onPress: closing(row.onPress) } : row,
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

function AthletePanel(p: ReadsProps) {
  const { switchMode } = useModeSwitch();
  const coaches = useUserMode((s) => s.isTrainerEligible);
  return (
    <Panel
      {...p}
      rows={useAthleteQuickActions(p.running !== null)}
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
  const [view, setView] = useState<PanelView | null>(null);
  return (
    <>
      {open ? <Reads {...p} onView={setView} /> : null}
      {view ? <QuickActionsPanelPresenter {...view} /> : null}
    </>
  );
}
