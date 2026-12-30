import { router, usePathname } from "expo-router";
import { useEffect, useMemo } from "react";
import { chatThreadRoute } from "@/application/notifications/chatPushRoute";
import { newMessageTargets } from "@/domain/services/chat.service";
import { useQuickActions } from "@/state/quick-actions";
import { useUserMode } from "@/state/user-mode";
import { ScheduleSheetContainer } from "@/ui/containers/coachCalendar/ScheduleSheetContainer";
import { useChatThreads } from "@/ui/hooks/useChat";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useT } from "@/ui/hooks/useT";
import { showScheduledSession } from "@/ui/navigation/showLogged";
import { ChatNewMessagePresenter } from "@/ui/presenters/chat/ChatNewMessagePresenter";
import { PickerSheetPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanSheets";

/** New message, straight from P: the inbox's own sheet. */
function MessageSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { threads, refresh } = useChatThreads();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const targets = useMemo(
    () => newMessageTargets(threads, t("train:quickActions.yourClient")),
    [threads, t],
  );
  return (
    <ChatNewMessagePresenter
      visible
      targets={targets}
      onClose={onClose}
      onPick={(channelId) => {
        onClose();
        router.push(chatThreadRoute(channelId) as never);
      }}
    />
  );
}

function CoachSheets() {
  const t = useT();
  const pathname = usePathname();
  const sheet = useQuickActions((s) => s.sheet);
  const onClose = useQuickActions((s) => s.closeSheet);
  const picking = sheet === "train" || sheet === "weight";
  // Reads the clients only once a sheet needs them.
  const roster = useGetTrainerClients(picking || sheet === "schedule");
  const active = useMemo(
    () =>
      roster.data
        ?.filter((c) => c.status === "active")
        .map((c) => ({
          id: c.id,
          name: c.name?.trim() || t("train:quickActions.client"),
        })) ?? null,
    [roster.data, t],
  );

  const onPick = (id: string) => {
    const client = active?.find((c) => c.id === id);
    if (!client) return;
    onClose();
    const params = { id: client.id, name: client.name };
    router.push(
      (sheet === "weight"
        ? {
            pathname: "/(app)/clients/[id]/log-weight",
            params: {
              ...params,
              from:
                pathname === `/clients/${client.id}`
                  ? "quickActionsOnClient"
                  : "quickActions",
            },
          }
        : // The session starts from a workout on the client's Training tab.
          {
            pathname: "/(app)/clients/[id]",
            params: { ...params, tab: "training" },
          }) as never,
    );
  };

  const failed = active === null && roster.error !== null;
  return (
    <>
      <PickerSheetPresenter
        visible={picking}
        title={
          sheet === "weight"
            ? t("train:quickActions.logClientWeight")
            : t("train:quickActions.trainClient")
        }
        options={
          failed
            ? []
            : (active?.map((c) => ({ id: c.id, title: c.name })) ?? null)
        }
        empty={failed ? "" : t("train:quickActions.noClients")}
        error={failed ? t("train:quickActions.clientsError") : null}
        onPick={onPick}
        onClose={onClose}
        testID="quick-actions-client-picker"
      />
      {sheet === "message" ? <MessageSheet onClose={onClose} /> : null}
      {sheet === "schedule" ? (
        <ScheduleSheetContainer
          target={{ mode: "create" }}
          clients={active}
          onClose={onClose}
          onSaved={(message, saved) => {
            if (saved.open) showScheduledSession(saved.startsAt, message);
          }}
        />
      ) : null}
    </>
  );
}

/** The sheets a coach's quick actions open (PER-242), mounted at the root. */
export function QuickActionSheetsContainer() {
  const isCoach = useUserMode((s) => s.mode === "coach");
  // Never left open for the next mode or account.
  useEffect(() => () => useQuickActions.getState().closeSheet(), [isCoach]);
  return isCoach ? <CoachSheets /> : null;
}
