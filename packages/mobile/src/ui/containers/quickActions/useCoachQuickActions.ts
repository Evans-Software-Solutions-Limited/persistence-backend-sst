import { router } from "expo-router";
import { useQuickActions } from "@/state/quick-actions";
import {
  IconCalendar,
  IconChart,
  IconDumbbell,
  IconMessage,
  IconUsers,
} from "@/ui/components/icons";
import {
  computeClientSeatVerdict,
  useFeatureGate,
} from "@/ui/hooks/useFeatureGate";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { coachClientRoutes } from "@/ui/containers/coachClients/routes";
import { COACH_TAB_HREFS } from "@/ui/navigation/coachTabs";
import type { QuickActionRow } from "@/ui/presenters/quickActions/QuickActionsPanelPresenter";

/** The coach's list (canvas FC6, FC7). `running`: no second session. */
export function useCoachQuickActions(running: boolean): QuickActionRow[] {
  const openSheet = useQuickActions((s) => s.openSheet);
  const gate = useFeatureGate("trainer_clients");
  const subscription = useMySubscription().data ?? null;
  const clients = useGetTrainerClients().data ?? [];
  const seat = computeClientSeatVerdict(
    subscription,
    clients.filter((c) => c.status === "active").length,
  );
  // The Clients tab already explains a plan without clients, or with no seat
  // left, and offers the way out. "unknown" is a plan not loaded yet: carry
  // on, and the server decides.
  const noClients = !gate.allowed && gate.reason !== "unknown";
  const toClients = () => router.dismissTo(COACH_TAB_HREFS.clients as never);
  const forClients = (open: () => void) => (noClients ? toClients : open);

  return [
    {
      id: "train-client",
      icon: IconDumbbell,
      title: "Train a client now",
      subtitle: "Log their session live, beside them",
      disabled: running,
      onPress: forClients(() => openSheet("train")),
    },
    {
      id: "schedule-session",
      icon: IconCalendar,
      title: "Schedule a session",
      subtitle: "Pick a client and a time",
      onPress: forClients(() => openSheet("schedule")),
    },
    {
      // The canvas adds "Or a group of clients"; there are no group messages.
      id: "message-client",
      icon: IconMessage,
      title: "Message a client",
      onPress: forClients(() => openSheet("message")),
    },
    {
      id: "add-client",
      icon: IconUsers,
      title: "Add a client",
      subtitle: "Profile, set up, invite",
      onPress:
        noClients || seat.atCap
          ? toClients
          : () => router.push(coachClientRoutes.add() as never),
    },
    {
      id: "log-client-weight",
      icon: IconChart,
      title: "Log a client's weight",
      onPress: forClients(() => openSheet("weight")),
    },
  ];
}
