import { act, render, waitFor } from "@testing-library/react-native";
import { setCurrentLanguage } from "@persistence/i18n";
import type { ReactNode } from "react";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import type { AuthSession } from "@/domain/ports/auth.port";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { localDayISO } from "@/shared/utils";
import { useFuelSheets, type SnapStart } from "@/state/fuel-sheets";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import type { SnapAISheetProps } from "@/ui/presenters/SnapAISheetPresenter";
import { SnapAISheetContainer } from "../SnapAISheetContainer";
import { settle } from "../../../../__tests__/test-utils";

const mockProbe: { last: SnapAISheetProps | null } = { last: null };

jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
jest.mock("@/ui/presenters/SnapAISheetPresenter", () => ({
  SnapAISheetPresenter: (props: SnapAISheetProps) => {
    mockProbe.last = props;
    return null;
  },
}));

(globalThis as Record<string, unknown>).fetch = jest.fn(async () => ({
  ok: true,
  status: 200,
  headers: { get: () => null },
  json: async () => ({ data: {} }),
}));

const USER = "user-1";

function makeAdapters(online = true) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@b.com",
    expiresAt: Date.now() + 60_000,
  };
  const auth = {
    getSession: jest.fn(async () => ok(session)),
    onAuthStateChange: jest.fn((cb: (s: AuthSession | null) => void) => {
      cb(session);
      return () => {};
    }),
    getAccessToken: jest.fn(async () => "t"),
  } as unknown as Adapters["auth"];
  return {
    storage,
    api,
    adapters: {
      api,
      auth,
      storage,
      health: {} as Adapters["health"],
      notifications: {} as Adapters["notifications"],
      netInfo: {
        isConnected: async () => online,
        subscribe: (cb: (c: boolean) => void) => {
          cb(online);
          return () => {};
        },
      } as unknown as Adapters["netInfo"],
    } as Adapters,
  };
}

function Wrapper({
  adapters,
  children,
}: {
  adapters: Adapters;
  children: ReactNode;
}) {
  return <AdapterProvider adapters={adapters}>{children}</AdapterProvider>;
}

function mount(online = true) {
  const made = makeAdapters(online);
  render(
    <Wrapper adapters={made.adapters}>
      <SnapAISheetContainer />
    </Wrapper>,
  );
  return made;
}

function open(snapStart: SnapStart) {
  act(() => useFuelSheets.getState().openSnap(snapStart, "dinner"));
}

beforeEach(() => {
  mockProbe.last = null;
  act(() =>
    useFuelSheets.setState({
      sheet: null,
      slot: "breakfast",
      date: localDayISO(),
      rev: 0,
      userMealId: null,
      snapStart: null,
    }),
  );
});

afterEach(() => act(() => setCurrentLanguage("en")));

it("an error on screen follows the language", async () => {
  mount();
  open({ kind: "cameraUnavailable" });
  expect(mockProbe.last?.errorMessage).toBe(
    "Couldn't open the camera — try the photo library.",
  );
  act(() => setCurrentLanguage("de"));
  expect(mockProbe.last?.errorMessage).toBe(
    "Die Kamera konnte nicht geöffnet werden – versuche es mit deinen Fotos.",
  );
  await settle();
});

describe.each([
  ["en", "de", "1.25", "1,25"],
  ["de", "en", "1,25", "1.25"],
] as const)("a typed amount, %s then %s", (from, to, typed, rewritten) => {
  it("is written again and Done keeps it", async () => {
    setCurrentLanguage(from);
    const { api } = mount();
    api.aiEstimate = {
      overallConfidence: 0.9,
      notes: "",
      foods: [
        {
          name: "Steak",
          quantity: 2,
          unit: "slice",
          estimatedGrams: 120,
          kcal: 300,
          proteinG: 30,
          carbsG: 0,
          fatG: 20,
          confidence: 0.9,
        },
      ],
    };
    open({
      kind: "photo",
      photo: { base64: "BASE64DATA", mediaType: "image/jpeg" },
    });
    await waitFor(() => expect(mockProbe.last?.stage).toBe("confirm"));
    act(() => mockProbe.last!.onOpenAmount(0));
    act(() => mockProbe.last!.amountEditor!.onSelectUnit("serving"));
    act(() => mockProbe.last!.amountEditor!.onChangeText(typed));
    act(() => setCurrentLanguage(to));
    expect(mockProbe.last!.amountEditor!.text).toBe(rewritten);
    act(() => mockProbe.last!.amountEditor!.onDone());
    // 1.25 slices of 60 g.
    expect(mockProbe.last!.items[0]!.estimatedGrams).toBe(75);
    await settle();
  });
});
