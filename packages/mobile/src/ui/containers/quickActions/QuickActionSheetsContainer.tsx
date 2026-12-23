import { router } from "expo-router";
import { useEffect, useMemo } from "react";
import { Alert } from "react-native";
import { chatThreadRoute } from "@/application/notifications/chatPushRoute";
import { newMessageTargets } from "@/domain/services/chat.service";
import { useQuickActions } from "@/state/quick-actions";
import { useUserMode } from "@/state/user-mode";
import { ScheduleSheetContainer } from "@/ui/containers/coachCalendar/ScheduleSheetContainer";
import { useChatThreads } from "@/ui/hooks/useChat";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { ChatNewMessagePresenter } from "@/ui/presenters/chat/ChatNewMessagePresenter";
import { PickerSheetPresenter } from "@/ui/presenters/coachMealPlans/CoachPlanSheets";

/** New message, straight from P: the inbox's own sheet. */
function MessageSheet({ onClose }: { onClose: () => void }) {
  const { threads, refresh } = useChatThreads();
  useEffect(() => {
    void refresh();
  }, [refresh]);
  const targets = useMemo(
    () => newMessageTargets(threads, "Your client"),
    [threads],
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
  const sheet = useQuickActions((s) => s.sheet);
  const onClose = useQuickActions((s) => s.closeSheet);
  const picking = sheet === "train" || sheet === "weight";
  // Reads the clients only once a sheet needs them.
  const roster = useGetTrainerClients(picking || sheet === "schedule");
  const active = useMemo(
    () =>
      roster.data
        ?.filter((c) => c.status === "active")
        .map((c) => ({ id: c.id, name: c.name?.trim() || "Client" })) ?? null,
    [roster.data],
  );

  const onPick = (id: string) => {
    const client = active?.find((c) => c.id === id);
    if (!client) return;
    onClose();
    const params = { id: client.id, name: client.name };
    router.push(
      (sheet === "weight"
        ? { pathname: "/(app)/clients/[id]/log-weight", params }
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
          sheet === "weight" ? "Log a client's weight" : "Train a client now"
        }
        options={
          failed
            ? []
            : (active?.map((c) => ({ id: c.id, title: c.name })) ?? null)
        }
        empty={failed ? "" : "No active clients yet."}
        error={failed ? "Couldn't load your clients." : null}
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
          onSaved={(message) => {
            onClose();
            Alert.alert(message);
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
