import { act, renderHook } from "@testing-library/react-native";
import { useOnePhoneWaitingStore } from "@/state/one-phone-waiting";
import {
  fakeApi,
  ME,
  waitingRow,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import {
  useOnePhoneWaitingCount,
  useRefreshOnePhoneWaiting,
} from "../useOnePhoneWaiting";

const mockMe = ME;
const mockApi = fakeApi();
jest.mock("../useAdapters", () => ({
  useAdapters: () => ({ api: { onePhone: mockApi } }),
}));
jest.mock("../useAuth", () => ({
  useAuth: () => ({ session: { userId: mockMe } }),
}));
beforeEach(() => {
  jest.useFakeTimers();
  useOnePhoneWaitingStore.setState({
    userId: ME,
    items: [
      waitingRow({ expiresAt: new Date(Date.now() + 60_000).toISOString() }),
      waitingRow({
        id: "later",
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    ],
  });
});
afterEach(() => jest.useRealTimers());

it("counts what is waiting, and drops one when its time runs out on screen", () => {
  const r = renderHook(() => useOnePhoneWaitingCount());
  expect(r.result.current).toBe(2);
  act(() => jest.advanceTimersByTime(90_000));
  expect(r.result.current).toBe(1);
  r.unmount();
  expect(jest.getTimerCount()).toBe(0);
});

it("keeps the list when a refresh throws offline", async () => {
  mockApi.waiting.mockRejectedValue(new Error("offline"));
  const r = renderHook(() => useRefreshOnePhoneWaiting());
  await act(async () => r.result.current());
  expect(useOnePhoneWaitingStore.getState().items).toHaveLength(2);
});
