import { renderHook } from "@testing-library/react-native";
import { sendPendingAnswer } from "@/application/emailUpdates/emailUpdates";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useEmailUpdatesSync } from "../useEmailUpdatesSync";

jest.mock("@/application/emailUpdates/emailUpdates", () => ({
  sendPendingAnswer: jest.fn(async () => undefined),
}));
jest.mock("@/ui/hooks/useAdapters");
jest.mock("@/ui/hooks/useAuth");
jest.mock("@/ui/hooks/useOnlineStatus");

const api = {};

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAdapters).mockReturnValue({ api } as never);
  jest.mocked(useOnlineStatus).mockReturnValue(true);
});

it("sends the waiting answer once an account is signed in", () => {
  jest.mocked(useAuth).mockReturnValue({ session: null } as never);
  const { rerender } = renderHook(() => useEmailUpdatesSync());
  expect(sendPendingAnswer).not.toHaveBeenCalled();

  jest
    .mocked(useAuth)
    .mockReturnValue({ session: { email: "sam@example.com" } } as never);
  rerender({});

  expect(sendPendingAnswer).toHaveBeenCalledWith(api, "sam@example.com");
});

it("waits for a connection", () => {
  jest.mocked(useOnlineStatus).mockReturnValue(false);
  jest
    .mocked(useAuth)
    .mockReturnValue({ session: { email: "sam@example.com" } } as never);
  renderHook(() => useEmailUpdatesSync());
  expect(sendPendingAnswer).not.toHaveBeenCalled();
});
