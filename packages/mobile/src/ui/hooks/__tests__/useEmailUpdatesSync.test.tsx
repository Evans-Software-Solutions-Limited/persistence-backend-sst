import { renderHook } from "@testing-library/react-native";
import {
  sendPendingAnswer,
  setSignedInEmail,
} from "@/application/emailUpdates/emailUpdates";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useEmailUpdatesSync } from "../useEmailUpdatesSync";

jest.mock("@/application/emailUpdates/emailUpdates", () => ({
  sendPendingAnswer: jest.fn(async () => undefined),
  setSignedInEmail: jest.fn(),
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

it("says who is signed in before anything can send, and when they leave", () => {
  jest
    .mocked(useAuth)
    .mockReturnValue({ session: { email: "sam@example.com" } } as never);
  const order: string[] = [];
  jest.mocked(setSignedInEmail).mockImplementation((email) => {
    order.push(`signed in: ${email}`);
  });
  jest.mocked(sendPendingAnswer).mockImplementation(async () => {
    order.push("send");
  });
  const { rerender } = renderHook(() => useEmailUpdatesSync());
  expect(order).toEqual(["signed in: sam@example.com", "send"]);

  jest.mocked(useAuth).mockReturnValue({ session: null } as never);
  rerender({});
  expect(order.at(-1)).toBe("signed in: null");
});

it("doesn't say nobody is signed in while it is still finding out", () => {
  jest
    .mocked(useAuth)
    .mockReturnValue({ session: null, isLoading: true } as never);
  const { rerender } = renderHook(() => useEmailUpdatesSync());
  expect(setSignedInEmail).not.toHaveBeenCalled();

  jest
    .mocked(useAuth)
    .mockReturnValue({ session: null, isLoading: false } as never);
  rerender({});
  expect(setSignedInEmail).toHaveBeenCalledWith(null);
});

it("waits for a connection", () => {
  jest.mocked(useOnlineStatus).mockReturnValue(false);
  jest
    .mocked(useAuth)
    .mockReturnValue({ session: { email: "sam@example.com" } } as never);
  renderHook(() => useEmailUpdatesSync());
  expect(sendPendingAnswer).not.toHaveBeenCalled();
});
