import { act, renderHook } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { NotificationsPort } from "@/domain/ports/notifications.port";
import { useRestTimerWith } from "../useRestTimer";

describe("useRestTimer in German", () => {
  afterEach(() => setCurrentLanguage("en"));

  it("words the notification in the language at the time it is scheduled", async () => {
    const schedule = jest.fn(async () => "n1");
    const notifications = {
      getPermissionStatus: async () => "granted" as const,
      scheduleLocalNotification: schedule,
      cancelLocalNotification: async () => {},
    } as unknown as NotificationsPort;
    const storage = new InMemoryStorageAdapter();
    const hook = renderHook(() =>
      useRestTimerWith({ storage, notifications, userId: "u" }),
    );
    setCurrentLanguage("de");
    await act(async () => {
      hook.result.current.start(60, "Bench Press");
    });
    expect(schedule).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Pause vorbei",
        body: "Bench Press – nächster Satz bereit",
      }),
    );
    act(() => hook.result.current.skip());
    hook.unmount();
  });
});
