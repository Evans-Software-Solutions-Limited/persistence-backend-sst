import { setCurrentLanguage } from "@persistence/i18n";
import { router } from "expo-router";
import React from "react";
import { AppState, Share } from "react-native";
import * as Clipboard from "expo-clipboard";
import { act, fireEvent, waitFor } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { renderWithTheme, settle } from "../../../../__tests__/test-utils";
import {
  TogetherPartnersContainer,
  TRANSIENT_RETRY_MS,
} from "../TogetherPartnersContainer";
import {
  TogetherPartnersPresenter,
  type TogetherPartnersPresenterProps,
} from "../../presenters/TogetherPartnersPresenter";
import { PartnerRequestSheet } from "../../presenters/onePhone/PartnerRequestSheet";
import { usePartnerRequests } from "@/state/partner-requests";
import {
  fakeApi,
  refuse,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import type { TogetherSocialApi } from "@/domain/ports/togetherSocial.port";
let mockPermission: { granted: boolean } | null = { granted: false };
const mockRequestPermission = jest.fn(async () => ({ granted: true }));
jest.mock("expo-camera", () => ({
  CameraView: jest.requireActual("react-native").View,
  useCameraPermissions: () => [mockPermission, mockRequestPermission],
}));
jest.mock("expo-clipboard", () => ({
  setStringAsync: jest.fn(async () => {}),
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "9cadb8b7-c5ce-4c74-b458-e78296864282",
}));
const mockReport = jest.fn();
jest.mock("@/diagnostics/together/togetherReport", () => ({
  reportTogetherFailure: (failure: unknown) => mockReport(failure),
}));
let mockUser: string | null = "u";
let mockApi: TogetherSocialApi | undefined;
let mockOnePhone: ReturnType<typeof fakeApi> | undefined;
jest.mock("@/ui/hooks/useAdapters", () => ({
  useAdapters: () => ({
    api: { togetherSocial: mockApi, onePhone: mockOnePhone },
    storage: { getCachedProfilePage: () => null },
  }),
}));
jest.mock("@/ui/hooks/useAuth", () => ({
  useAuth: () => ({ session: mockUser ? { userId: mockUser } : null }),
}));
jest.mock("expo-linking", () => ({
  createURL: (path: string, o: { queryParams: { code: string } }) =>
    `persistencemobile://${path}?code=${o.queryParams.code}`,
}));
let mockParams: Record<string, string> = {};
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: any) => jest.requireActual("react").useEffect(cb, [cb]),
  useLocalSearchParams: () => mockParams,
  router: { back: jest.fn() },
  useNavigation: () => ({
    // As the router: the param goes, and the screen sees it on its next render.
    setParams: (next: Record<string, string | undefined>) => {
      const merged = { ...mockParams, ...next };
      mockParams = Object.fromEntries(
        Object.entries(merged).filter(([, v]) => v !== undefined),
      ) as Record<string, string>;
    },
  }),
}));
const ok = <T,>(value: T) => ({ ok: true as const, value });
const page = <T,>(data: T[]) => ok({ data, nextCursor: null });
const friend = {
  id: "r",
  userId: "u",
  friendId: "f",
  initiatedBy: "f",
  status: "accepted" as const,
  createdAt: "2026-10-01",
  updatedAt: "2026-10-01",
  person: { userId: "f", displayName: "Mia", avatarUrl: null },
};
const DAY = 86_400_000;
const CODES = ["a", "b", "d", "e"].map((c) => c.repeat(32));
let issued = 0;
const issue = (days = 7) => ({
  code: CODES[issued++]!,
  expiresAt: new Date(Date.now() + days * DAY).toISOString(),
});
/** What the screen shares: the link with your code in it. */
async function sharedCode(r: ReturnType<typeof renderWithTheme>) {
  (Clipboard.setStringAsync as jest.Mock).mockClear();
  await act(async () => props(r).onCopyLink());
  const link = (Clipboard.setStringAsync as jest.Mock).mock.calls[0]?.[0];
  return (link as string | undefined)?.split("code=")[1];
}
/** The phone's storage, which the shared mock doesn't keep. */
const disk = new Map<string, string>();
function setup() {
  mockUser = "u";
  mockPermission = { granted: false };
  mockRequestPermission.mockResolvedValue({ granted: true });
  mockApi = {
    // As the server: each issue is a new code, and cancels the last.
    personCode: jest.fn(async () => ok(issue())),
    resolvePersonCode: jest.fn(async () =>
      ok({ userId: "private", displayName: "Private person", avatarUrl: null }),
    ),
    getProfile: jest.fn(async () => ok({ discoverable: false })),
    profile: jest.fn(async () => ok({ discoverable: true })),
    blocked: jest.fn(async () => ok({ data: [], nextCursor: null })),
    friends: jest.fn(async () => page([friend])),
    requests: jest.fn(async () =>
      page([{ ...friend, id: "pending", status: "pending" as const }]),
    ),
    offers: jest.fn(async () => page([])),
    people: jest.fn(async () =>
      page([{ userId: "x", displayName: "Tom", avatarUrl: null }]),
    ),
    request: jest.fn(async () => ok({ requestId: "new", status: "pending" })),
    decide: jest.fn(async () =>
      ok({ requestId: "pending", status: "accepted" }),
    ),
    remove: jest.fn(async () => ok({ removed: true })),
    block: jest.fn(async () => ok({ blocked: true })),
    report: jest.fn(async () => ok({ reportId: "report" })),
    offer: jest.fn(),
    template: jest.fn(),
    copy: jest.fn(async () => ok({ workoutId: "copy" })),
    revoke: jest.fn(),
  };
  return mockApi;
}
const props = (r: ReturnType<typeof renderWithTheme>) =>
  r.UNSAFE_getByType(TogetherPartnersPresenter)
    .props as TogetherPartnersPresenterProps;
beforeEach(async () => {
  mockParams = {};
  jest.clearAllMocks();
  jest
    .spyOn(AppState, "addEventListener")
    .mockReturnValue({ remove: jest.fn() });
  issued = 0;
  disk.clear();
  jest
    .spyOn(AsyncStorage, "getItem")
    .mockImplementation(async (key) => disk.get(key) ?? null);
  jest.spyOn(AsyncStorage, "setItem").mockImplementation(async (key, value) => {
    disk.set(key, value);
  });
  jest.spyOn(AsyncStorage, "removeItem").mockImplementation(async (key) => {
    disk.delete(key);
  });
});
it("loads real relationship names and sends deliberate accept once", async () => {
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  expect(props(r).friends[0].displayName).toBe("Mia");
  await act(async () => {
    props(r).onDecide("pending", "accept");
    props(r).onDecide("pending", "accept");
  });
  expect(api.decide).toHaveBeenCalledTimes(1);
  expect(api.decide).toHaveBeenCalledWith(
    expect.any(String),
    "pending",
    "accept",
  );
});
it("keeps durable mutation identity across ambiguous failure and screen remount", async () => {
  const api = setup();
  (api.remove as jest.Mock).mockResolvedValueOnce({
    ok: false,
    error: { code: "network" },
  });
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => props(r).onRemove("f"));
  const key = (api.remove as jest.Mock).mock.calls[0][0];
  expect(props(r).error).toMatch(/Could not confirm/);
  r.unmount();
  const next = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(next).loading).toBe(false));
  await act(async () => props(next).onRemove("f"));
  expect((api.remove as jest.Mock).mock.calls[1][0]).toBe(key);
  expect(
    await AsyncStorage.getItem("together.social.retry.v1:u:remove:f"),
  ).toBeNull();
});
it("drops late account responses and retained callbacks", async () => {
  const api = setup();
  let resolve!: (v: unknown) => void;
  (api.friends as jest.Mock).mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  const old = props(r);
  mockUser = "v";
  (api.friends as jest.Mock).mockResolvedValue(page([]));
  r.rerender(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => {
    resolve(page([friend]));
    old.onRemove("f");
  });
  expect(props(r).friends).toEqual([]);
  expect(api.remove).not.toHaveBeenCalled();
});
it("does not send when account changes while persisting a command", async () => {
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  let resolve!: (v: string | null) => void;
  jest.spyOn(AsyncStorage, "getItem").mockImplementationOnce(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  act(() => props(r).onBlock("f"));
  mockUser = "v";
  r.rerender(<TogetherPartnersContainer />);
  await act(async () => resolve(null));
  expect(api.block).not.toHaveBeenCalled();
});
it("does not show stale search results after query changes", async () => {
  const api = setup();
  let resolve!: (v: unknown) => void;
  (api.people as jest.Mock).mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onQuery("Tom"));
  act(() => props(r).onSearch());
  act(() => props(r).onQuery("Mia"));
  await act(async () =>
    resolve(page([{ userId: "x", displayName: "Tom", avatarUrl: null }])),
  );
  expect(props(r).results).toEqual([]);
});
it("fails closed without authentication or a supported API", async () => {
  setup();
  mockApi = undefined;
  const r = renderWithTheme(<TogetherPartnersContainer />);
  expect(props(r).available).toBe(false);
  expect(props(r).error).toMatch(/unavailable/);
  mockUser = null;
  r.rerender(<TogetherPartnersContainer />);
  expect(props(r).error).toMatch(/Sign in/);
});
it("copies only a rendered authorized offer selected for review", async () => {
  const api = setup();
  const offer = {
    id: "offer",
    senderId: "f",
    recipientId: "u",
    plan: { name: "Push", exercises: [] },
    createdAt: "2026-10-01",
    revoked: false,
  };
  (api.offers as jest.Mock).mockResolvedValue(
    page([
      offer,
      { ...offer, id: "wrong", recipientId: "other" },
      { ...offer, id: "revoked", revoked: true },
    ]),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  expect(props(r).offers).toHaveLength(1);
  await act(async () => props(r).onCopy("offer"));
  expect(api.copy).not.toHaveBeenCalled();
  act(() => props(r).onOffer(offer));
  await act(async () => props(r).onCopy("offer"));
  expect(api.copy).toHaveBeenCalledWith(expect.any(String), "offer");
});
it("resolves a private code and requires a separate invitation with its proof", async () => {
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onCode("b".repeat(32)));
  await act(async () => props(r).onResolve());
  expect(api.request).not.toHaveBeenCalled();
  expect(props(r).results[0].displayName).toBe("Private person");
  await act(async () => props(r).onRequest("private"));
  expect(api.request).toHaveBeenCalledWith(
    expect.any(String),
    "private",
    "b".repeat(32),
  );
});
it("issues your code once, when the Add tab first opens", async () => {
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  // A new code replaces the last one, so looking at your partners asks for none.
  expect(api.personCode).not.toHaveBeenCalled();
  act(() => props(r).onTab("Add"));
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  expect(props(r).qr).toBeTruthy();
  expect(props(r).notice).toBe("");
  act(() => props(r).onTab("Partners"));
  act(() => props(r).onTab("Add"));
  await act(async () => props(r).onRefresh());
  expect(api.personCode).toHaveBeenCalledTimes(1);
});
it("says when your code couldn't be made, and tries again only when asked", async () => {
  mockParams = { code: "1" };
  const api = setup();
  (api.personCode as jest.Mock).mockRejectedValueOnce(new Error("offline"));
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).error).toMatch(/Could not confirm/));
  expect(props(r).tab).toBe("Add");
  expect(api.personCode).toHaveBeenCalledTimes(1);
  await act(async () => props(r).onRetryCode());
  expect(props(r).codeReady).toBe(true);
  expect(props(r).error).toBe("");
});
it("opens a partner's link with them found, and invites only when asked", async () => {
  mockParams = { code: "c".repeat(32) };
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() =>
    expect(props(r).results[0]?.displayName).toBe("Private person"),
  );
  expect(props(r).tab).toBe("Add");
  expect(api.resolvePersonCode).toHaveBeenCalledWith("c".repeat(32));
  expect(api.request).not.toHaveBeenCalled();
  // Someone else's link never issues a code of yours, so no QR is waiting.
  await waitFor(() => expect(props(r).busy).toBe(false));
  await act(async () => {});
  expect(api.personCode).not.toHaveBeenCalled();
  expect(props(r).codeReady).toBe(false);
  expect(r.queryByTestId("together-partner-qr")).toBeNull();
  await act(async () => props(r).onRequest("private"));
  expect(api.request).toHaveBeenCalledWith(
    expect.any(String),
    "private",
    "c".repeat(32),
  );
});
it("keeps your code across visits, so a shared link goes on working", async () => {
  const api = setup();
  const first = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(first).loading).toBe(false));
  act(() => props(first).onTab("Add"));
  await waitFor(() => expect(props(first).codeReady).toBe(true));
  const shared = await sharedCode(first);
  expect(shared).toBe(CODES[0]);
  first.unmount();

  // The screen again, as after a restart: only the phone's storage is left.
  mockParams = { code: "1" };
  const again = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(again).codeReady).toBe(true));
  await waitFor(() => expect(props(again).loading).toBe(false));
  expect(await sharedCode(again)).toBe(shared);
  expect(api.personCode).toHaveBeenCalledTimes(1);
  again.unmount();

  // Offline it still shows.
  (api.friends as jest.Mock).mockRejectedValue(new Error("offline"));
  (api.personCode as jest.Mock).mockRejectedValue(new Error("offline"));
  const offline = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() =>
    expect(props(offline).error).toMatch(/Could not refresh/),
  );
  expect(props(offline).codeReady).toBe(true);
  offline.unmount();

  // And on someone else's link, beside them.
  mockParams = { code: "c".repeat(32) };
  const linked = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(linked).results).toHaveLength(1));
  expect(linked.getByTestId("together-partner-qr")).toBeTruthy();
  expect(api.personCode).toHaveBeenCalledTimes(1);
});
it("a tap on Add after someone else's link does issue yours", async () => {
  mockParams = { code: "c".repeat(32) };
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).results).toHaveLength(1));
  await waitFor(() => expect(props(r).busy).toBe(false));
  act(() => props(r).onTab("Add"));
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  expect(api.personCode).toHaveBeenCalledTimes(1);
});
it("replaces an expired code, kept or on screen", async () => {
  mockParams = { code: "1" };
  const api = setup();
  (api.personCode as jest.Mock).mockImplementationOnce(async () =>
    ok(issue(1)),
  );
  const first = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(first).codeReady).toBe(true));
  first.unmount();

  const clock = jest.spyOn(Date, "now").mockReturnValue(Date.now() + 2 * DAY);
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  expect(await sharedCode(r)).toBe(CODES[1]);
  expect(api.personCode).toHaveBeenCalledTimes(2);

  // Past its end while the screen is open: never copied or shared.
  clock.mockReturnValue(Date.now() + 8 * DAY);
  expect(await sharedCode(r)).toBeUndefined();
  clock.mockRestore();
});
it("takes the next code by itself when one runs out on screen", async () => {
  mockParams = { code: "1" };
  const api = setup();
  (api.personCode as jest.Mock).mockImplementationOnce(async () =>
    ok(issue(400 / DAY)),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(api.personCode).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  expect(await sharedCode(r)).toBe(CODES[1]);
});
it("doesn't show a code that had expired when it came, and asks on Try again", async () => {
  mockParams = { code: "1" };
  const api = setup();
  (api.personCode as jest.Mock).mockImplementationOnce(async () =>
    ok(issue(-1)),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).error).toMatch(/Could not confirm/));
  await act(async () => {});
  expect(props(r).codeReady).toBe(false);
  expect(api.personCode).toHaveBeenCalledTimes(1);
  await act(async () => props(r).onRetryCode());
  expect(await sharedCode(r)).toBe(CODES[1]);
});
it("never gives one account's code to another on the same phone", async () => {
  mockParams = { code: "1" };
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  expect(await sharedCode(r)).toBe(CODES[0]);
  mockUser = "v";
  r.rerender(<TogetherPartnersContainer />);
  expect(props(r).codeReady).toBe(false);
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  expect(await sharedCode(r)).toBe(CODES[1]);
  expect(api.personCode).toHaveBeenCalledTimes(2);
});
it("starts Find by name clean, and closing it clears what it found", async () => {
  setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onFinding(true));
  act(() => props(r).onQuery("Tom"));
  await act(async () => props(r).onSearch());
  expect(props(r).results).toHaveLength(1);
  act(() => props(r).onFinding(false));
  expect(props(r).finding).toBe(false);
  expect(props(r).results).toEqual([]);
});
it("reports and blocks only through confirmed mutations", async () => {
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => props(r).onReport("f", "spam"));
  expect(api.report).toHaveBeenCalledWith(expect.any(String), {
    subjectUserId: "f",
    context: "together",
    reason: "spam",
  });
  await act(async () => props(r).onBlock("f"));
  expect(api.block).toHaveBeenCalledWith(expect.any(String), "f", true);
});
it("explains rejected loads, search and code lookup without fake data", async () => {
  const api = setup();
  (api.friends as jest.Mock).mockRejectedValueOnce(new Error("offline"));
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).error).toMatch(/Could not refresh/));
  expect(props(r).friends).toEqual([]);
  await act(async () => props(r).onRefresh());
  act(() => props(r).onQuery("Mia"));
  (api.people as jest.Mock).mockRejectedValueOnce(new Error("offline"));
  await act(async () => props(r).onSearch());
  expect(props(r).error).toMatch(/Search is unavailable/);
  act(() => props(r).onCode("invalid"));
  await act(async () => props(r).onResolve());
  expect(api.resolvePersonCode).not.toHaveBeenCalled();
  act(() => props(r).onCode("b".repeat(32)));
  (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce({
    ok: false,
    error: { kind: "api", code: "not_found", status: 404 },
  });
  await act(async () => props(r).onResolve());
  expect(props(r).error).toMatch(/unavailable or expired/);
});
it("loads remaining relationship pages and honest limited search", async () => {
  const api = setup();
  (api.friends as jest.Mock)
    .mockResolvedValueOnce(ok({ data: [friend], nextCursor: "second" }))
    .mockResolvedValueOnce(
      page([
        {
          ...friend,
          id: "second",
          friendId: "g",
          person: { userId: "g", displayName: "Tom", avatarUrl: null },
        },
      ]),
    );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  expect(props(r).friends).toHaveLength(2);
  (api.people as jest.Mock).mockResolvedValueOnce(
    ok({ data: [], nextCursor: "more" }),
  );
  act(() => props(r).onQuery("Mi"));
  await act(async () => props(r).onSearch());
  expect(props(r).notice).toMatch(/Refine the name/);
  act(() => props(r).onTab("Partners"));
  expect(props(r).results).toEqual([]);
});

it("requests camera only deliberately, deduplicates scans and closes it in background", async () => {
  const api = setup();
  const listener = jest.spyOn(AppState, "addEventListener");
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  expect(mockRequestPermission).not.toHaveBeenCalled();
  await act(async () => props(r).onScan());
  const wrapper = props(r).scanner as React.ReactElement<{
    camera: React.ReactElement<{ onBarcodeScanned(v: { data: string }): void }>;
  }>;
  const scanner = wrapper.props.camera;
  expect(scanner).toBeTruthy();
  await act(async () => {
    scanner.props.onBarcodeScanned({ data: "b".repeat(32) });
    scanner.props.onBarcodeScanned({ data: "b".repeat(32) });
  });
  expect(api.resolvePersonCode).toHaveBeenCalledTimes(1);
  expect(props(r).scanner).toBeUndefined();
  mockPermission = { granted: true };
  await act(async () => props(r).onScan());
  act(() => listener.mock.calls.at(-1)![1]("background"));
  expect(props(r).scanner).toBeUndefined();
  listener.mockRestore();
});
it("opens the camera after Android's permission dialog backgrounds the app", async () => {
  // The system dialog sends the app to "background"; that used to cancel
  // the scan being granted, so the camera never opened.
  setup();
  const listener = jest.spyOn(AppState, "addEventListener");
  let resolve!: (v: { granted: boolean }) => void;
  mockRequestPermission.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onScan());
  const onChange = listener.mock.calls.at(-1)![1];
  act(() => onChange("background"));
  await act(async () => resolve({ granted: true }));
  act(() => onChange("active"));
  expect(props(r).scanner).toBeTruthy();
  // Once open, a real trip to the background still closes it.
  act(() => onChange("background"));
  expect(props(r).scanner).toBeUndefined();
  listener.mockRestore();
  await settle();
});
it("closes the scanner sheet when it is dismissed", async () => {
  setup();
  mockPermission = { granted: true };
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => props(r).onScan());
  expect(props(r).scanner).toBeTruthy();
  act(() => props(r).onCancelScan!());
  expect(props(r).scanner).toBeUndefined();
});
it("rejects late permission results after switching tabs or unmounting", async () => {
  setup();
  let resolve!: (v: { granted: boolean }) => void;
  mockRequestPermission.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onScan());
  act(() => props(r).onTab("Partners"));
  await act(async () => resolve({ granted: true }));
  expect(props(r).scanner).toBeUndefined();
  mockRequestPermission.mockImplementationOnce(
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  const old = props(r);
  act(() => old.onScan());
  r.unmount();
  await act(async () => {
    resolve({ granted: true });
    old.onScan();
    old.onRefresh();
    old.onSearch();
    old.onResolve();
  });
});
it("offers paste fallback after camera denial or failure and reports copy failure", async () => {
  setup();
  mockRequestPermission.mockResolvedValueOnce({ granted: false });
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => props(r).onScan());
  expect(props(r).error).toMatch(/Camera permission/);
  mockRequestPermission.mockRejectedValueOnce(new Error("camera"));
  await act(async () => props(r).onScan());
  expect(props(r).error).toMatch(/Camera is unavailable/);
  await act(async () => props(r).onCopyLink());
  expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
  await act(async () => props(r).onTab("Add"));
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  (Clipboard.setStringAsync as jest.Mock).mockRejectedValueOnce(
    new Error("clipboard"),
  );
  await act(async () => props(r).onCopyLink());
  expect(props(r).error).toMatch(/Could not copy/);
  act(() => props(r).onBack());
  expect(router.back).toHaveBeenCalled();
});
it("hides a deferred code resolution and mutation response after unmount", async () => {
  const api = setup();
  let resolve!: (v: unknown) => void;
  (api.resolvePersonCode as jest.Mock).mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onCode("b".repeat(32)));
  act(() => props(r).onResolve());
  r.unmount();
  await act(async () =>
    resolve(ok({ userId: "f", displayName: "Private", avatarUrl: null })),
  );
  const next = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(next).loading).toBe(false));
  (api.report as jest.Mock).mockReturnValueOnce(
    new Promise((r) => {
      resolve = r;
    }),
  );
  await act(async () => props(next).onReport("f", "other"));
  next.unmount();
  await act(async () => resolve(ok({ reportId: "r" })));
});
it("rejects repeated cursors and null names without fabricating profile data", async () => {
  const api = setup();
  (api.friends as jest.Mock).mockResolvedValue(
    ok({ data: [], nextCursor: "repeat" }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).error).toMatch(/Could not refresh/));
  (api.friends as jest.Mock).mockResolvedValue(
    page([{ ...friend, userId: "f", friendId: "u", person: undefined }]),
  );
  await act(async () => props(r).onRefresh());
  expect(props(r).friends[0]).toMatchObject({
    userId: "f",
    displayName: null,
    avatarUrl: null,
  });
  await act(async () => props(r).onSearch());
  expect(api.people).not.toHaveBeenCalled();
});

it("does not report stale errors from searches or code requests after account changes", async () => {
  const api = setup();
  let reject!: (reason: unknown) => void;
  (api.people as jest.Mock).mockReturnValueOnce(
    new Promise((_, r) => {
      reject = r;
    }),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  act(() => props(r).onQuery("Mia"));
  act(() => props(r).onSearch());
  mockUser = "v";
  r.rerender(<TogetherPartnersContainer />);
  await act(async () => reject(new Error("old")));
  await waitFor(() => expect(props(r).loading).toBe(false));
  expect(props(r).error).toBe("");
  (api.resolvePersonCode as jest.Mock).mockReturnValueOnce(
    new Promise((_, r) => {
      reject = r;
    }),
  );
  act(() => props(r).onCode("b".repeat(32)));
  act(() => props(r).onResolve());
  r.unmount();
  await act(async () => reject(new Error("old")));
});
it("never exposes or mutates another account after a queued storage write", async () => {
  const api = setup();
  let finish!: (v: void) => void;
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  jest.spyOn(AsyncStorage, "setItem").mockImplementationOnce(
    () =>
      new Promise((done) => {
        finish = done;
      }),
  );
  await act(async () => props(r).onRemove("f"));
  mockUser = "v";
  r.rerender(<TogetherPartnersContainer />);
  await act(async () => finish());
  expect(api.remove).not.toHaveBeenCalled();
});
it("declines explicitly and filters self from search", async () => {
  const api = setup();
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => props(r).onDecide("pending", "reject"));
  expect(api.decide).toHaveBeenCalledWith(
    expect.any(String),
    "pending",
    "reject",
  );
  (api.people as jest.Mock).mockResolvedValue(
    page([
      { userId: "u", displayName: "Self", avatarUrl: null },
      { userId: "other", displayName: "Other", avatarUrl: null },
    ]),
  );
  act(() => props(r).onQuery("Other"));
  await act(async () => props(r).onSearch());
  expect(props(r).results.map((p) => p.userId)).toEqual(["other"]);
  await act(async () => props(r).onRequest("other"));
  expect(api.request).toHaveBeenCalledWith(
    expect.any(String),
    "other",
    undefined,
  );
});

it("shares and copies a link to you, not the bare code", async () => {
  mockParams = { code: "1" };
  setup();
  const share = jest
    .spyOn(Share, "share")
    .mockResolvedValue({ action: "sharedAction", activityType: undefined });
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).codeReady).toBe(true));
  const link = `persistencemobile://together/partners?code=${"a".repeat(32)}`;
  act(() => props(r).onShareLink());
  // Words a person would send, with the link in them (PER-265).
  expect(share).toHaveBeenCalledWith({
    message: `Become my training partner on Persistence: ${link}`,
  });
  await act(async () => props(r).onCopyLink());
  expect(Clipboard.setStringAsync).toHaveBeenCalledWith(link);
  // The raw code is never printed (PER-241).
  expect(r.queryByText(new RegExp("a".repeat(8)))).toBeNull();

  share.mockRejectedValueOnce(new Error("unavailable"));
  act(() => props(r).onShareLink());
  await r.findByText("Could not share the link. Copy it instead.");
  share.mockRestore();
});
it("does not poll partners and only the user pull drives the refresh indicator", async () => {
  const api = setup();
  const interval = jest.spyOn(global, "setInterval");
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  expect(interval).not.toHaveBeenCalledWith(expect.any(Function), 20000);
  expect(props(r).refreshing).toBe(false);
  let resolve!: (value: any) => void;
  (api.friends as jest.Mock).mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  act(() => props(r).onRefresh());
  expect(props(r).refreshing).toBe(true);
  await act(async () => resolve(page([friend])));
  await waitFor(() => expect(props(r).refreshing).toBe(false));
  r.unmount();
  interval.mockRestore();
});
it("reconciles a stale pending request once the same person is accepted", async () => {
  const api = setup();
  (api.friends as jest.Mock).mockResolvedValue(
    page([{ ...friend, initiatedBy: "u" }]),
  );
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).friends).toHaveLength(1));
  expect(props(r).requests).toHaveLength(0);
});
describe("cold-start transient failures (PER-80)", () => {
  const transient = (code: string, status?: number) => ({
    ok: false as const,
    error: { kind: "api" as const, code, message: code, status },
  });
  afterEach(() => jest.useRealTimers());

  it("retries one transient automatic failure silently and shows the partners once it succeeds", async () => {
    jest.useFakeTimers();
    const api = setup();
    (api.friends as jest.Mock).mockResolvedValueOnce(transient("unauthorized"));
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(props(r).error).toBe("");
    expect(props(r).friends).toEqual([]);
    expect(api.friends).toHaveBeenCalledTimes(1);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS);
    });
    expect(api.friends).toHaveBeenCalledTimes(2);
    expect(props(r).error).toBe("");
    expect(props(r).friends[0].displayName).toBe("Mia");
  });

  it("surfaces the error when the retry also fails transiently", async () => {
    jest.useFakeTimers();
    const api = setup();
    (api.friends as jest.Mock)
      .mockResolvedValueOnce(transient("network"))
      .mockResolvedValueOnce(transient("timeout"));
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(props(r).error).toBe("");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS);
    });
    expect(api.friends).toHaveBeenCalledTimes(2);
    expect(props(r).error).toMatch(/Could not refresh/);
  });

  it("retries a throttled cold start (503 at the API edge) once but not a 4xx", async () => {
    jest.useFakeTimers();
    const api = setup();
    (api.friends as jest.Mock).mockResolvedValueOnce(transient("server", 503));
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(api.friends).toHaveBeenCalledTimes(1));
    expect(props(r).error).toBe("");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS);
    });
    await waitFor(() => expect(props(r).friends).toHaveLength(1));
    expect(props(r).error).toBe("");

    (api.friends as jest.Mock).mockResolvedValueOnce(transient("server", 400));
    await act(async () => props(r).onRefresh());
    expect(props(r).error).toMatch(/Could not refresh/);
  });

  it("surfaces a transient failure immediately when the user pulls to refresh", async () => {
    const api = setup();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    (api.friends as jest.Mock).mockResolvedValueOnce(transient("network"));
    await act(async () => props(r).onRefresh());
    expect(props(r).error).toMatch(/Could not refresh/);
    expect(props(r).friends[0].displayName).toBe("Mia");
  });
});

it("tells somebody who opens their own link that it's theirs, without asking the server", async () => {
  // The phone issues and keeps its code, then its own link is opened here.
  mockParams = { code: "1" };
  const api = setup();
  const first = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(first).codeReady).toBe(true));
  first.unmount();
  mockParams = { code: "a".repeat(32) };
  const r = renderWithTheme(<TogetherPartnersContainer />);
  const own =
    "This is your own link. Send it to the person you want to train with.";
  await r.findByText(own);
  expect(api.resolvePersonCode).not.toHaveBeenCalled();
  expect(props(r).results).toEqual([]);
  // Coming back to the app reloads the lists, and the message stays.
  await act(async () => {
    await props(r).onRefresh();
  });
  expect(props(r).error).toBe(own);
  // Somebody else's link first, then their own: the other person goes.
  mockParams = { code: "c".repeat(32) };
  r.rerender(<TogetherPartnersContainer />);
  await waitFor(() =>
    expect(props(r).results[0]?.displayName).toBe("Private person"),
  );
  r.rerender(<TogetherPartnersContainer />);
  mockParams = { code: "a".repeat(32) };
  r.rerender(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).error).toBe(own));
  expect(props(r).results).toEqual([]);
});

describe("a partner's link that doesn't get through", () => {
  const refused = (code: string, status?: number) => ({
    ok: false as const,
    error: { kind: "api" as const, code, message: code, status },
  });
  afterEach(() => jest.useRealTimers());

  it("loads the lists after a cold start where they and the link both failed", async () => {
    jest.useFakeTimers();
    mockParams = { code: "c".repeat(32) };
    const api = setup();
    (api.friends as jest.Mock).mockResolvedValueOnce(refused("server", 503));
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      refused("server", 503),
    );
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    // The lists' own retry lands while the lookup still holds the lock.
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS * 2);
    });
    expect(props(r).results[0]?.displayName).toBe("Private person");
    expect(api.friends).toHaveBeenCalledTimes(2);
    expect(props(r).error).toBe("");
  });

  it("keeps the link while the session is still being read", async () => {
    mockParams = { code: "c".repeat(32) };
    const api = setup();
    // Every mount starts signed out, and mounts again once the session is read.
    mockUser = null;
    const r = renderWithTheme(<TogetherPartnersContainer />);
    expect(mockParams.code).toBe("c".repeat(32));
    mockUser = "u";
    r.rerender(<TogetherPartnersContainer />);
    await waitFor(() =>
      expect(props(r).results[0]?.displayName).toBe("Private person"),
    );
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(1);
    expect(props(r).tab).toBe("Add");
  });

  it("opening the same link again tries again", async () => {
    mockParams = { code: "c".repeat(32) };
    const api = setup();
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      refused("not_found", 404),
    );
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() =>
      expect(props(r).error).toMatch(/unavailable or expired/),
    );
    // The code left the address once it was read.
    expect(mockParams.code).toBeUndefined();
    r.rerender(<TogetherPartnersContainer />);
    mockParams = { code: "c".repeat(32) };
    r.rerender(<TogetherPartnersContainer />);
    await waitFor(() =>
      expect(props(r).results[0]?.displayName).toBe("Private person"),
    );
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(2);
    expect(props(r).error).toBe("");
  });

  it("doesn't call a code expired when there were too many searches", async () => {
    const api = setup();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    act(() => props(r).onCode("b".repeat(32)));
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      refused("server", 429),
    );
    await act(async () => props(r).onResolve());
    expect(props(r).error).toMatch(/Search is unavailable/);
    expect(props(r).error).not.toMatch(/expired/);
  });

  it("finds the person when the link is opened with this screen already up", async () => {
    const api = setup();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    expect(props(r).tab).toBe("Partners");
    expect(api.resolvePersonCode).not.toHaveBeenCalled();
    // The router hands an open screen new params; it is not mounted again.
    mockParams = { code: "c".repeat(32) };
    r.rerender(<TogetherPartnersContainer />);
    await waitFor(() =>
      expect(props(r).results[0]?.displayName).toBe("Private person"),
    );
    expect(api.resolvePersonCode).toHaveBeenCalledWith("c".repeat(32));
    expect(props(r).tab).toBe("Add");
    // A second link, from someone else, replaces the first.
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      ok({ userId: "other", displayName: "Other person", avatarUrl: null }),
    );
    mockParams = { code: "d".repeat(32) };
    r.rerender(<TogetherPartnersContainer />);
    await waitFor(() =>
      expect(props(r).results[0]?.displayName).toBe("Other person"),
    );
    expect(api.request).not.toHaveBeenCalled();
  });

  it("tries an opened link again after a cold-start failure, and finds them", async () => {
    jest.useFakeTimers();
    mockParams = { code: "c".repeat(32) };
    const api = setup();
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      refused("server", 503),
    );
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(1);
    expect(props(r).error).toBe("");
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS);
    });
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(2);
    expect(props(r).results[0]?.displayName).toBe("Private person");
    expect(props(r).error).toBe("");
    expect(mockReport).not.toHaveBeenCalled();
  });

  it("doesn't call a code expired when the lookup never reached the server", async () => {
    jest.useFakeTimers();
    mockParams = { code: "c".repeat(32) };
    const api = setup();
    (api.resolvePersonCode as jest.Mock)
      .mockResolvedValueOnce(refused("network"))
      .mockResolvedValueOnce(refused("timeout"));
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await act(async () => {
      await jest.advanceTimersByTimeAsync(0);
    });
    await act(async () => {
      await jest.advanceTimersByTimeAsync(TRANSIENT_RETRY_MS);
    });
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(2);
    expect(props(r).error).toMatch(/Connect to the internet and try again/);
    expect(props(r).error).not.toMatch(/expired/);
    expect(props(r).results).toEqual([]);
    expect(mockReport).toHaveBeenCalledWith({
      mode: "online",
      stage: "partner-code",
      code: "timeout",
      copy: "fallback",
    });
  });

  it("says a code is unavailable or expired only when the server says so, at once", async () => {
    const api = setup();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    act(() => props(r).onCode("b".repeat(32)));
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      refused("not_found", 404),
    );
    await act(async () => props(r).onResolve());
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(1);
    expect(props(r).error).toMatch(/unavailable or expired/);
    expect(mockReport).toHaveBeenCalledWith({
      mode: "online",
      stage: "partner-code",
      code: "not_found",
      copy: "specific",
    });
    // A typed code that fails for want of signal isn't retried behind the
    // person's back, and isn't called expired either.
    (api.resolvePersonCode as jest.Mock).mockResolvedValueOnce(
      refused("network"),
    );
    await act(async () => props(r).onResolve());
    expect(api.resolvePersonCode).toHaveBeenCalledTimes(2);
    expect(props(r).error).toMatch(/Connect to the internet and try again/);
  });
});

describe("one phone (PER-254)", () => {
  afterEach(() => {
    mockOnePhone = undefined;
  });
  const qrVisible = () => usePartnerRequests.getState().ownQrVisible;

  it("draws a request over my QR during a workout, and only there", async () => {
    setup();
    const onAccept = jest.fn();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    const open = () => r.UNSAFE_getByType(PartnerRequestSheet).props.offer;
    act(() =>
      usePartnerRequests.setState({
        atQr: {
          offer: {
            requestId: "r1",
            name: "Jo Hart",
            avatarUrl: null,
            justNow: true,
          },
          busy: false,
          failed: false,
          onAccept,
          onNotNow: jest.fn(),
        },
      }),
    );
    expect(open()).toBeNull();
    act(() => props(r).onTab("Add"));
    await waitFor(() => expect(props(r).codeReady).toBe(true));
    expect(open()).toMatchObject({ name: "Jo Hart" });
    fireEvent.press(r.getByText("Accept"));
    expect(onAccept).toHaveBeenCalledTimes(1);
    act(() => props(r).onTab("Partners"));
    expect(open()).toBeNull();
    act(() => usePartnerRequests.setState({ atQr: null }));
  });

  it("says when my own QR is on screen, and when it closes or I leave", async () => {
    setup();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    expect(qrVisible()).toBe(false);
    act(() => props(r).onTab("Add"));
    await waitFor(() => expect(props(r).codeReady).toBe(true));
    expect(qrVisible()).toBe(true);
    act(() => props(r).onTab("Partners"));
    expect(qrVisible()).toBe(false);
    act(() => props(r).onTab("Add"));
    expect(qrVisible()).toBe(true);
    // Covered by the search sheet, nobody can scan it.
    act(() => props(r).onFinding(true));
    expect(qrVisible()).toBe(false);
    act(() => props(r).onFinding(false));
    expect(qrVisible()).toBe(true);
    r.unmount();
    expect(qrVisible()).toBe(false);
  });

  it("reads both lists again once a request is answered in its sheet", async () => {
    const api = setup();
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    expect(api.friends).toHaveBeenCalledTimes(1);
    await act(async () => usePartnerRequests.getState().answered());
    expect(api.friends).toHaveBeenCalledTimes(2);
    expect(api.requests).toHaveBeenCalledTimes(2);
  });

  it("mutes a partner and shares numbers from their row, only once chosen", async () => {
    setup();
    mockOnePhone = fakeApi();
    const mia = { userId: "f", displayName: "Mia", avatarUrl: null };
    mockOnePhone.previousNumbers.mockResolvedValue(
      ok([
        {
          person: mia,
          allowed: false,
          allowedSince: null,
          sharesWithMe: false,
        },
      ]),
    );
    const r = renderWithTheme(<TogetherPartnersContainer />);
    await waitFor(() => expect(props(r).loading).toBe(false));
    expect(props(r).onePhone).toBeUndefined();
    act(() => props(r).onSelect(mia));
    await waitFor(() => expect(props(r).onePhone).toBeTruthy());
    expect(props(r).onePhone).toMatchObject({
      muted: null,
      numbers: { allowed: false },
    });
    await act(async () => props(r).onePhone!.onMute(true));
    expect(mockOnePhone.setMuted).toHaveBeenCalledWith(
      "f",
      expect.any(String),
      true,
    );
    expect(props(r).onePhone!.muted).toMatchObject({ person: mia });
    await act(async () => props(r).onePhone!.onNumbers(true));
    expect(props(r).onePhone!.numbers).toMatchObject({ allowed: true });
  });

  describe("a change that is refused", () => {
    const mia = { userId: "f", displayName: "Mia", avatarUrl: null };
    const sam = { userId: "s", displayName: "Sam", avatarUrl: null };
    const FAILED = /Could not change that/;
    const refused = refuse(undefined, "network");
    const open = async () => {
      const api = setup();
      (api.friends as jest.Mock).mockResolvedValue(
        page([
          friend,
          { ...friend, id: "r2", friendId: "s", initiatedBy: "s", person: sam },
        ]),
      );
      mockOnePhone = fakeApi();
      const r = renderWithTheme(<TogetherPartnersContainer />);
      await waitFor(() => expect(props(r).friends).toHaveLength(2));
      act(() => props(r).onSelect(mia));
      await waitFor(() => expect(props(r).onePhone).toBeTruthy());
      return r;
    };

    it("says so on that partner's sheet, and on nobody else's", async () => {
      const r = await open();
      mockOnePhone!.setMuted.mockResolvedValue(refused as never);
      await act(async () => props(r).onePhone!.onMute(true));
      expect(r.getByText(FAILED)).toBeTruthy();
      expect(props(r).onePhone!.muted).toBeNull();
      act(() => props(r).onSelect(null));
      act(() => props(r).onSelect(sam));
      expect(r.queryByText(FAILED)).toBeNull();
    });
    it("doesn't repeat an old error when the same sheet is opened again", async () => {
      const r = await open();
      mockOnePhone!.setMuted.mockResolvedValue(refused as never);
      await act(async () => props(r).onePhone!.onMute(true));
      act(() => props(r).onSelect(null));
      act(() => props(r).onSelect(mia));
      expect(r.queryByText(FAILED)).toBeNull();
    });
    it.each([
      ["another partner's sheet is open", sam],
      ["the sheet is closed", null],
    ])("stays quiet when it comes back once %s", async (_when, next) => {
      const r = await open();
      let answer!: (value: never) => void;
      mockOnePhone!.setMuted.mockReturnValue(
        new Promise((done) => (answer = done)) as never,
      );
      act(() => props(r).onePhone!.onMute(true));
      act(() => props(r).onSelect(null));
      if (next) {
        act(() => props(r).onSelect(next));
        // One change at a time: this sheet waits, but blames nobody.
        expect(props(r).onePhone!.busy).toBe(true);
      }
      await act(async () => answer(refused as never));
      expect(r.queryByText(FAILED)).toBeNull();
      if (next) expect(props(r).onePhone!.busy).toBe(false);
      act(() => props(r).onSelect(mia));
      expect(r.queryByText(FAILED)).toBeNull();
      // And it did move back.
      expect(props(r).onePhone!.muted).toBeNull();
    });
  });
});
it("clears the sent notice once it's answered, even after the language changed", async () => {
  const api = setup();
  (api.requests as jest.Mock).mockResolvedValue(
    page([{ ...friend, id: "out", initiatedBy: "u", status: "pending" }]),
  );
  (api.friends as jest.Mock).mockResolvedValue(page([]));
  const r = renderWithTheme(<TogetherPartnersContainer />);
  await waitFor(() => expect(props(r).loading).toBe(false));
  await act(async () => props(r).onRequest("f"));
  expect(props(r).notice).toBe("Training partner invitation sent.");
  try {
    act(() => setCurrentLanguage("de"));
    expect(props(r).notice).not.toBe("Training partner invitation sent.");
    expect(props(r).notice).toBeTruthy();
    (api.requests as jest.Mock).mockResolvedValue(page([]));
    await act(async () => props(r).onRefresh());
    expect(props(r).notice).toBe("");
  } finally {
    act(() => setCurrentLanguage("en"));
  }
});
