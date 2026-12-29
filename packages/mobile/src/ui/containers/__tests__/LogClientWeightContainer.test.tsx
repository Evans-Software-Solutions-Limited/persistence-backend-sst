import { setCurrentLanguage } from "@persistence/i18n";
import { act, render, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ok, fail, type ApiError } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { LogClientWeightProps } from "@/ui/presenters/LogClientWeightPresenter";

import { LogClientWeightContainer } from "@/ui/containers/LogClientWeightContainer";
import { backToEnglish } from "../../../../__tests__/coachLeftInEnglish";

const mockBack = jest.fn();
const mockShowLogged = jest.fn();
jest.mock("@/ui/navigation/showLogged", () => ({
  showLoggedClientWeight: (...a: unknown[]) => mockShowLogged(...a),
}));
const mockParams: { id?: string; name?: string; from?: string } = {
  id: "client-1",
  name: "Jordan",
};
jest.mock("expo-router", () => ({
  useRouter: () => ({ back: mockBack, canGoBack: () => true }),
  useLocalSearchParams: () => mockParams,
}));

const mockProfile: { weightUnit: "kg" | "lb" | null } = { weightUnit: null };
jest.mock("@/ui/hooks/useProfilePage", () => ({
  useProfilePage: () => ({
    payload: mockProfile.weightUnit
      ? { profile: { weightUnit: mockProfile.weightUnit } }
      : null,
  }),
}));

const mockCaptured: { props: LogClientWeightProps | null } = { props: null };
jest.mock("@/ui/presenters/LogClientWeightPresenter", () => ({
  LogClientWeightPresenter: (props: LogClientWeightProps) => {
    mockCaptured.props = props;
    return null;
  },
}));

function props(): LogClientWeightProps {
  if (!mockCaptured.props) throw new Error("presenter not rendered");
  return mockCaptured.props;
}

function renderWithApi(logClientWeight: jest.Mock) {
  const adapters = { api: { logClientWeight } } as unknown as Adapters;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AdapterProvider adapters={adapters}>{children}</AdapterProvider>
  );
  return render(<LogClientWeightContainer />, { wrapper });
}

describe("LogClientWeightContainer", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockParams.id = "client-1";
    mockParams.name = "Jordan";
    delete mockParams.from;
    mockProfile.weightUnit = null;
  });

  it("passes the client name through", () => {
    renderWithApi(jest.fn(async () => ok({})));
    expect(props().clientName).toBe("Jordan");
    expect(props().defaultUnit).toBeUndefined();
  });

  it("starts the unit toggle on the coach's weight preference (PER-98)", () => {
    mockProfile.weightUnit = "lb";
    renderWithApi(jest.fn(async () => ok({})));
    expect(props().defaultUnit).toBe("lb");
  });

  it("logs the weight then navigates back on success", async () => {
    const logClientWeight = jest.fn(async () => ok({}));
    renderWithApi(logClientWeight);
    await act(async () => {
      await props().onSave({ weightKg: 82, bodyFatPercentage: null });
    });
    // Body fat left blank → the key is omitted from the request entirely.
    expect(logClientWeight).toHaveBeenCalledWith("client-1", { weightKg: 82 });
    expect(props().success).toBe(true);
    await waitFor(() => expect(mockBack).toHaveBeenCalled());
  });

  it.each([
    ["quickActions", false],
    ["quickActionsOnClient", true],
  ])(
    "after a save from %s, shows the client's page (PER-266)",
    async (from, onTheirPage) => {
      mockParams.from = from;
      renderWithApi(jest.fn(async () => ok({})));
      await act(async () => {
        await props().onSave({ weightKg: 82, bodyFatPercentage: null });
      });
      await waitFor(() =>
        expect(mockShowLogged).toHaveBeenCalledWith(
          { id: "client-1", name: "Jordan" },
          onTheirPage,
          expect.any(Function),
        ),
      );
      expect(mockBack).not.toHaveBeenCalled();
    },
  );

  it("moves nobody when a quick-action save fails (PER-266)", async () => {
    jest.useFakeTimers();
    try {
      mockParams.from = "quickActions";
      renderWithApi(
        jest.fn(async () => fail({ kind: "api", code: "network" })),
      );
      await act(async () => {
        await props().onSave({ weightKg: 82, bodyFatPercentage: null });
      });
      jest.advanceTimersByTime(2000);
      expect(mockShowLogged).not.toHaveBeenCalled();
      expect(mockBack).not.toHaveBeenCalled();
      expect(props().error).not.toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ["while the success message shows", true],
    ["while the save is still running", false],
  ])("doesn't go back again if the coach left %s", async (_when, saved) => {
    jest.useFakeTimers();
    try {
      let finish!: () => void;
      const { unmount } = renderWithApi(
        jest.fn(() => new Promise((r) => (finish = () => r(ok({}))))),
      );
      act(() => void props().onSave({ weightKg: 82, bodyFatPercentage: null }));
      if (saved) {
        await act(async () => finish());
        expect(props().success).toBe(true);
      }
      props().onBack();
      unmount();
      await act(async () => finish());
      jest.advanceTimersByTime(2000);
      expect(mockBack).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it("includes bodyFatPercentage when the coach filled it in", async () => {
    const logClientWeight = jest.fn(async () => ok({}));
    renderWithApi(logClientWeight);
    await act(async () => {
      await props().onSave({ weightKg: 82, bodyFatPercentage: 19.5 });
    });
    expect(logClientWeight).toHaveBeenCalledWith("client-1", {
      weightKg: 82,
      bodyFatPercentage: 19.5,
    });
  });

  it("surfaces an error on failure", async () => {
    const err: ApiError = { kind: "api", code: "server", message: "no" };
    renderWithApi(jest.fn(async () => fail(err)));
    await act(async () => {
      await props().onSave({ weightKg: 82, bodyFatPercentage: null });
    });
    expect(props().error).toBeTruthy();
    expect(props().success).toBe(false);
  });

  it("no-ops when the route has no client id", async () => {
    mockParams.id = undefined;
    const logClientWeight = jest.fn(async () => ok({}));
    renderWithApi(logClientWeight);
    await act(async () => {
      await props().onSave({ weightKg: 82, bodyFatPercentage: null });
    });
    expect(logClientWeight).not.toHaveBeenCalled();
  });
});

describe("LogClientWeightContainer in German (PER-246)", () => {
  beforeEach(() => {
    mockParams.id = "client-1";
  });
  afterEach(backToEnglish);

  it("a failed save already on screen changes with the language", async () => {
    const err: ApiError = { kind: "api", code: "server", message: "no" };
    renderWithApi(jest.fn(async () => fail(err)));
    await act(async () => {
      await props().onSave({ weightKg: 82, bodyFatPercentage: null });
    });
    expect(props().error).toBe("Couldn't log the weight. Please try again.");
    act(() => setCurrentLanguage("de"));
    expect(props().error).toBe(
      "Das Gewicht konnte nicht eingetragen werden. Bitte versuche es noch einmal.",
    );
  });
});
