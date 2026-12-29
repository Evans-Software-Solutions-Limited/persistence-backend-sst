import { setCurrentLanguage } from "@persistence/i18n";
import { act, renderHook, waitFor } from "@testing-library/react-native";
import * as ImagePicker from "expo-image-picker";
import type { ReactNode } from "react";
import { Alert, Linking } from "react-native";
import type {
  AthleteResource,
  ClientResource,
  CoachResource,
} from "@/domain/models/coachResources";
import { setupCoachForms } from "@/ui/containers/__tests__/coachFormsTestKit";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useCoachResourceActions } from "@/ui/hooks/useCoachResources";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useResourceImagePicker } from "@/ui/hooks/useResourceImagePicker";
import { useOpenResource } from "../useOpenResource";

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: false })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({
    granted: false,
  })),
  launchCameraAsync: jest.fn(),
  launchImageLibraryAsync: jest.fn(),
}));
jest.mock("@/lib/nativePermissionQueue", () => ({
  runNativePermissionRequest: (fn: () => Promise<unknown>) => fn(),
}));

const FILE: AthleteResource = {
  assignmentId: "a",
  resourceId: "r",
  kind: "file",
  title: "Technik",
  url: null,
  urlExpiresAt: null,
  mime: "application/pdf",
  bytes: 1,
  coach: { id: "c", name: "Ellie", avatarUrl: null },
  assignedAt: "2026-10-20T10:00:00",
  openedAt: null,
};

/** Runs a hook as a signed-in user, on or off line. */
async function mount<T>(hook: () => T, online = true) {
  const h = setupCoachForms({ online });
  const view = renderHook(
    () => ({ value: hook(), online: useOnlineStatus(), auth: useAuth() }),
    {
      wrapper: ({ children }: { children: ReactNode }) => (
        <AdapterProvider adapters={h.adapters}>{children}</AdapterProvider>
      ),
    },
  );
  await waitFor(() => {
    expect(view.result.current.online).toBe(online);
    expect(view.result.current.auth.session).not.toBeNull();
  });
  return () => view.result.current.value;
}

describe("coach resources messages in German", () => {
  let alert: jest.SpyInstance;
  beforeEach(() => {
    alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    setCurrentLanguage("de");
  });
  afterEach(() => {
    act(() => setCurrentLanguage("en"));
    jest.restoreAllMocks();
  });

  const opener = (row: AthleteResource, online?: boolean) =>
    mount(
      () => useOpenResource({ data: [row], refresh: async () => {} } as never),
      online,
    );

  it("says a file needs a connection", async () => {
    const open = await opener(FILE, false);
    await act(() => open()("a"));
    expect(alert).toHaveBeenCalledWith(
      "Du bist offline",
      expect.stringMatching(/^Zum Öffnen einer Datei brauchst du/),
      expect.any(Array),
      expect.anything(),
    );
  });

  it("says a file isn't available, and that a link didn't open", async () => {
    const file = await opener(FILE);
    await act(() => file()("a"));
    expect(alert).toHaveBeenLastCalledWith(
      "Öffnen hat nicht geklappt",
      expect.stringMatching(/^Diese Datei ist gerade nicht verfügbar/),
      expect.any(Array),
      expect.anything(),
    );
    jest.spyOn(Linking, "openURL").mockRejectedValue(new Error("no app"));
    const link = await opener({ ...FILE, kind: "link", url: "https://a.de" });
    await act(() => link()("a"));
    expect(alert).toHaveBeenLastCalledWith(
      "Öffnen hat nicht geklappt",
      "Versuche es gleich noch einmal.",
      expect.any(Array),
      expect.anything(),
    );
  });

  it("asks for the camera or the photos by name", async () => {
    const seen: string[] = [];
    for (const index of [0, 1]) {
      alert.mockImplementation((title: string, message, buttons) => {
        seen.push(title);
        // Two or more buttons is the Camera / Photo Library question.
        if (buttons && buttons.length > 1) buttons[index].onPress?.();
        else seen.push(message);
      });
      const { result } = renderHook(() => useResourceImagePicker());
      await act(async () => {
        await result.current.pick();
      });
    }
    expect(ImagePicker.launchCameraAsync).not.toHaveBeenCalled();
    expect(seen.filter((x) => x === "Foto hochladen")).toHaveLength(2);
    expect(seen.join("|")).toContain("Zugriff auf die Kamera");
    expect(seen.join("|")).toContain("Zugriff auf deine Fotos");
  });

  it("asks to wait while a share or a link is still being saved", async () => {
    const actions = await mount(() => useCoachResourceActions());
    const local = { id: "local-1" } as CoachResource;
    const shared = { assignmentId: "local-1" } as ClientResource;
    expect(await actions().remove("c", shared)).toEqual({
      ok: false,
      message: "Das wird noch geteilt. Versuche es gleich noch einmal.",
    });
    expect(await actions().archive(local)).toEqual({
      ok: false,
      message:
        "Dieser Link wird noch gespeichert. Versuche es gleich noch einmal.",
    });
  });
});
