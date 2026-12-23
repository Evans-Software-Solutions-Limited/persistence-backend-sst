import { router, useSegments } from "expo-router";
import { firstNameOf } from "@/domain/services/chat.service";
import { useUserMode } from "@/state/user-mode";
import type { TabBarMode } from "@/ui/components/foundation/TabBar";
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";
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
  const { client, name, elapsed, exercisesDone, exercisesTotal } = running;
  if (client) {
    const clientName = client.name.trim();
    return {
      eyebrow: "In session",
      title: clientName ? `${clientName} · ${name}` : name,
      elapsed,
      detail: `logging for ${clientName ? firstNameOf(clientName) : "your client"}`,
      button: "Open session",
      onOpen,
    };
  }
  return {
    eyebrow: "In progress",
    title: name,
    elapsed,
    detail: `${exercisesDone} of ${exercisesTotal} exercise${exercisesTotal === 1 ? "" : "s"}`,
    button: "Open workout",
    note: "Finish or discard it to start another.",
    onOpen,
  };
}

function Panel({
  rows,
  onSwitchMode,
  ...p
}: QuickActionsPanelProps & {
  rows: QuickActionRow[];
  onSwitchMode?: () => void;
}) {
  // Every action closes the panel first, so it's gone when you come back.
  const closing = (action: () => void) => () => {
    p.onClose();
    action();
  };
  const { running } = p;
  return (
    <QuickActionsPanelPresenter
      mode={p.mode}
      maxHeight={p.maxHeight}
      running={
        running
          ? runningBlock(
              running,
              closing(() =>
                router.push(
                  `/(app)/session?sessionId=${running.sessionId}` as never,
                ),
              ),
            )
          : null
      }
      rows={rows.map((row) =>
        row.onPress ? { ...row, onPress: closing(row.onPress) } : row,
      )}
      modeSwitch={
        onSwitchMode && {
          to: p.mode === "coach" ? "athlete" : "coach",
          onPress: closing(onSwitchMode),
        }
      }
    />
  );
}

function AthletePanel(p: QuickActionsPanelProps) {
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

function CoachPanel(p: QuickActionsPanelProps) {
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

/** What P opens. Mounted only while open, so its reads run only then. */
export function QuickActionsPanel(p: QuickActionsPanelProps) {
  return p.mode === "coach" ? <CoachPanel {...p} /> : <AthletePanel {...p} />;
}
