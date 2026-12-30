import { act, fireEvent, waitFor } from "@testing-library/react-native";
import { Alert } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import {
  recordUploadedPhotoSet,
  savePendingProgressPhotosCommand,
} from "@/application/commands/progressPhotos.command";
import type { AuthSession } from "@/domain/ports/auth.port";
import type {
  PendingProgressPhoto,
  ProgressPhotoPose,
  ProgressPhotoSet,
} from "@/domain/models/progressPhotos";
import { EMPTY_PROGRESS_PHOTOS } from "@/domain/services/progressPhotos.service";
import { ok } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { AddProgressPhotosContainer } from "../AddProgressPhotosContainer";
import {
  OWN_COMPARE_FOOTNOTE,
  ProgressPhotoCompareContainer,
} from "../ProgressPhotoCompareContainer";
import { ProgressPhotosGalleryContainer } from "../ProgressPhotosGalleryContainer";
import {
  ProgressPhotoViewerContainer,
  signedWeight,
} from "../ProgressPhotoViewerContainer";
import { poseFromLabel } from "../progressPhotoViews";

const mockPush = jest.fn();
const mockBack = jest.fn();
const mockParams: { setId?: string; pose?: string } = {};
/** The compare screen's own options: the back swipe is off off the Overview. */
const mockSetOptions = jest.fn();
const backSwipe = () => mockSetOptions.mock.calls.at(-1)?.[0]?.gestureEnabled;
jest.mock("expo-router", () => ({
  useNavigation: () => ({ setOptions: mockSetOptions }),
  useRouter: () => ({ push: mockPush, back: mockBack }),
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (cb: () => void) => {
    const React = jest.requireActual("react") as typeof import("react");
    React.useEffect(() => cb(), [cb]);
  },
}));
const mockUploads = jest.fn(async (..._a: unknown[]) => ({
  uploaded: 0,
  retrying: 0,
  failed: 0,
}));
jest.mock("@/application/commands/sync.command", () => ({
  ...jest.requireActual("@/application/commands/sync.command"),
  processSyncQueue: jest.fn(async () => ({})),
  processProgressPhotoUploads: (...a: unknown[]) => mockUploads(...a),
}));
jest.mock("@/adapters/api", () => ({
  ...jest.requireActual("@/adapters/api"),
  getApiBaseUrl: () => "https://api.test",
}));
const mockCapture = jest.fn();
/** The EXIF day the next picked photo carries (null: none). */
const mockExif: { day: string | null } = { day: null };
jest.mock("@/ui/hooks/useProgressPhotoCapture", () => ({
  useProgressPhotoCapture: () => ({
    capture: mockCapture,
    captureDated: async (pose: string) => {
      const photo = await mockCapture(pose);
      return photo ? { photo, takenOn: mockExif.day } : null;
    },
  }),
}));
const mockOrientation: string[] = [];
jest.mock("@/lib/screenOrientation", () => ({
  lockLandscape: async () => {
    mockOrientation.push("landscape");
  },
  lockPortrait: async () => {
    mockOrientation.push("portrait");
  },
}));

const USER = "athlete-1";

function setup() {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const session: AuthSession = {
    accessToken: "t",
    refreshToken: "r",
    userId: USER,
    email: "a@example.com",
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
  const adapters: Adapters = {
    api,
    auth,
    storage,
    health: {} as Adapters["health"],
    notifications: {} as Adapters["notifications"],
    netInfo: {} as Adapters["netInfo"],
  };
  const render = (ui: React.ReactElement) =>
    renderWithTheme(
      <AdapterProvider adapters={adapters}>{ui}</AdapterProvider>,
    );
  return { api, storage, render };
}

function serverSet(
  id: string,
  takenOn: string,
  kg: number | null,
  bodyFat: number | null = null,
): ProgressPhotoSet {
  return {
    id,
    takenOn,
    source: "self",
    status: "ready",
    createdAt: `${takenOn}T09:00:00.000Z`,
    updatedAt: `${takenOn}T09:00:00.000Z`,
    photos: (["front", "side", "back"] as const).map((pose) => ({
      id: `${id}-${pose}`,
      pose,
      bytes: 10,
      width: null,
      height: null,
      url: `https://view.test/${id}/${pose}.jpg`,
      expiresAt: "2026-11-25T10:15:00.000Z",
    })),
    weight: kg == null ? null : { kg, measuredAt: `${takenOn}T07:00:00.000Z` },
    bodyFat:
      bodyFat == null
        ? null
        : { percentage: bodyFat, measuredAt: `${takenOn}T07:00:00.000Z` },
  };
}

function photo(pose: ProgressPhotoPose): PendingProgressPhoto {
  return { pose, uri: `file:///c/${pose}.jpg`, bytes: 4, width: 1, height: 1 };
}

beforeEach(() => {
  jest.clearAllMocks();
  delete mockParams.setId;
  delete mockParams.pose;
  mockExif.day = null;
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("ProgressPhotosGalleryContainer (Y3)", () => {
  it("shows server sets and sets still uploading, and routes", async () => {
    const { api, storage, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", null),
    ];
    savePendingProgressPhotosCommand(storage, USER, {
      takenOn: "2026-11-25",
      photos: [photo("front"), photo("side"), photo("back")],
    });
    const s = render(<ProgressPhotosGalleryContainer />);
    await waitFor(() => expect(s.getByText("25 Oct")).toBeTruthy());
    expect(s.getByText("82.4 kg")).toBeTruthy();
    expect(s.getByText("Uploading")).toBeTruthy();
    expect(s.getByTestId("photo-gallery-pending-warning")).toBeTruthy();

    // With two or more dates a photo opens the compare on that date; Edit
    // opens the viewer.
    fireEvent.press(s.getByTestId("photo-set-s1-tiles-Side"));
    expect(mockPush).toHaveBeenLastCalledWith(
      "/(app)/progress-photos-compare?setId=s1&pose=side",
    );
    fireEvent.press(s.getByTestId("photo-set-s2-edit"));
    expect(mockPush).toHaveBeenLastCalledWith(
      "/(app)/progress-photo-viewer?setId=s2",
    );
    fireEvent.press(s.getByTestId("photo-gallery-add"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/progress-photos-add");
    fireEvent.press(s.getByTestId("photo-gallery-compare"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/progress-photos-compare");
    fireEvent.press(s.getByTestId("photo-gallery-back"));
    expect(mockBack).toHaveBeenCalled();
    await act(async () => {
      s.getByTestId("photo-gallery-screen");
    });
  });

  it("says when a set couldn't upload", async () => {
    const { storage, render } = setup();
    // One date: nothing to compare yet.
    const row = savePendingProgressPhotosCommand(storage, USER, {
      takenOn: "2026-11-25",
      photos: [photo("front"), photo("side"), photo("back")],
    });
    storage.savePendingProgressPhotoSet({ ...row, failed: "file_missing" });
    const s = render(<ProgressPhotosGalleryContainer />);
    await waitFor(() => expect(s.getByText("Couldn't upload")).toBeTruthy());
    expect(s.queryByTestId("photo-gallery-compare")).toBeNull();
  });
});

describe("ProgressPhotoCompareContainer (Brad, 15 Dec)", () => {
  const sideLabel = (
    s: ReturnType<ReturnType<typeof setup>["render"]>,
    slot: "left" | "right",
  ) =>
    s
      .getByTestId(`photo-compare-tile-${slot}`)
      .findByProps({ accessibilityRole: "image" }).props.accessibilityLabel;

  it("compares the first and latest sets side by side; tapping each side changes it", async () => {
    const { api, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4, 14.8),
      serverSet("s2", "2026-10-11", 81.9),
      serverSet("s3", "2026-09-27", 80.0, 16.0),
    ];
    const s = render(<ProgressPhotoCompareContainer />);
    await waitFor(() => expect(sideLabel(s, "left")).toBe("Front · 27 Sep"));
    expect(sideLabel(s, "right")).toBe("Front · 25 Oct");
    expect(s.getByTestId("photo-compare-side-s3-image").props.source).toEqual({
      uri: "https://view.test/s3/front.jpg",
      cacheKey: "s3-front",
    });
    expect(s.getByText(OWN_COMPARE_FOOTNOTE)).toBeTruthy();
    expect(s.getByText("All dates · 3 sets")).toBeTruthy();
    // The strip reads oldest → newest, in the athlete's unit.
    expect(s.getByText("80.0→82.4")).toBeTruthy();
    expect(s.getByText("16.0→14.8")).toBeTruthy();

    // Open the left date and choose 11 Oct for it.
    fireEvent.press(s.getByTestId("photo-compare-left"));
    fireEvent.press(s.getByTestId("photo-compare-left-dates-s2"));
    expect(sideLabel(s, "left")).toMatch(/· 11 Oct$/);
    // Open the right date, then the 27 Sep thumbnail fills the right.
    fireEvent.press(s.getByTestId("photo-compare-right"));
    fireEvent.press(s.getByTestId("photo-compare-thumb-s3"));
    expect(sideLabel(s, "right")).toMatch(/· 27 Sep$/);
    fireEvent.press(s.getByTestId("photo-compare-swap"));
    expect(sideLabel(s, "left")).toMatch(/· 27 Sep$/);
    expect(sideLabel(s, "right")).toMatch(/· 11 Oct$/);

    fireEvent.press(s.getByTestId("photo-compare-pose-Back"));
    expect(
      s.getByTestId("photo-compare-side-s3-image").props.source.cacheKey,
    ).toBe("s3-back");
    fireEvent.press(s.getByTestId("photo-compare-mode-wipe"));
    const wipe = s.getByTestId("photo-compare-wipe");
    fireEvent(wipe, "layout", {
      nativeEvent: { layout: { width: 300, height: 300, x: 0, y: 0 } },
    });
    fireEvent(wipe, "responderMove", { nativeEvent: { locationX: 60 } });
    expect(wipe.props.accessibilityValue).toMatchObject({ now: 20 });
    fireEvent.press(s.getByTestId("photo-compare-back"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("opens on the Overview; turns landscape for Side by side and back for the others", async () => {
    const { api, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", 81.9),
    ];
    mockOrientation.length = 0;
    const s = render(<ProgressPhotoCompareContainer />);
    expect(await s.findByTestId("photo-compare")).toBeTruthy();
    expect(
      s.getByTestId("photo-compare-mode-overview").props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(mockOrientation).toEqual(["portrait"]);
    expect(backSwipe()).toBe(true);
    fireEvent.press(s.getByTestId("photo-compare-mode-side"));
    expect(s.getByTestId("photo-compare-landscape")).toBeTruthy();
    expect(mockOrientation.at(-1)).toBe("landscape");
    expect(backSwipe()).toBe(false);
    fireEvent.press(s.getByTestId("photo-compare-landscape-close"));
    expect(s.getByTestId("photo-compare")).toBeTruthy();
    expect(mockOrientation.at(-1)).toBe("portrait");
    expect(backSwipe()).toBe(true);
    fireEvent.press(s.getByTestId("photo-compare-mode-wipe"));
    expect(backSwipe()).toBe(false);
    s.unmount();
    expect(mockOrientation.at(-1)).toBe("portrait");
    await act(async () => {});
  });

  it("a phone set that uploaded keeps its place under its server id", async () => {
    const { api, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", 81.9),
      serverSet("s3", "2026-09-27", 80.0),
    ];
    recordUploadedPhotoSet("local-cmp", "s2");
    mockParams.setId = "local-cmp";
    const s = render(<ProgressPhotoCompareContainer />);
    // Opened on the phone id: still 11 Oct, not the oldest set.
    await waitFor(() => expect(sideLabel(s, "left")).toBe("Front · 11 Oct"));
    expect(sideLabel(s, "right")).toBe("Front · 25 Oct");
  });

  it("opens on a chosen set against the latest, in the chosen pose", async () => {
    mockParams.setId = "s2";
    mockParams.pose = "side";
    const { api, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", 81.9),
      serverSet("s3", "2026-09-27", 80.0),
    ];
    const s = render(<ProgressPhotoCompareContainer />);
    await waitFor(() => expect(sideLabel(s, "left")).toBe("Side · 11 Oct"));
  });

  it("needs two dates", async () => {
    const { render } = setup();
    const s = render(<ProgressPhotoCompareContainer />);
    expect(s.getByText("Compare needs two dates")).toBeTruthy();
    expect(
      s.getByText("Add photos on two different days to compare them."),
    ).toBeTruthy();
    await act(async () => {});
  });

  it("with one date says to add another", async () => {
    const { api, render } = setup();
    api.progressPhotoSets = [serverSet("s1", "2026-10-25", 82.4)];
    const s = render(<ProgressPhotoCompareContainer />);
    await waitFor(() =>
      expect(
        s.getByText(
          "You have one set of photos so far. Add another day to compare.",
        ),
      ).toBeTruthy(),
    );
  });
});

describe("AddProgressPhotosContainer (Y3b)", () => {
  it("takes three photos, saves offline-safe and starts the upload", async () => {
    const { api, storage, render } = setup();
    mockCapture.mockImplementation(async (pose: ProgressPhotoPose) =>
      photo(pose),
    );
    const s = render(<AddProgressPhotosContainer />);
    expect(s.getByText("Add 3 more to save")).toBeTruthy();
    expect(s.getByText("—")).toBeTruthy();

    for (const pose of ["front", "side", "back"] as const) {
      await act(async () => {
        fireEvent.press(s.getByTestId(`add-photo-slot-${pose}`));
      });
    }
    expect(s.getByText("Save photos")).toBeTruthy();
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photos-save"));
    });
    const [row] = storage.getPendingProgressPhotoSets(USER);
    expect(row?.photos.map((p) => p.pose)).toEqual(["front", "side", "back"]);
    // The upload worker picks the set up; Save itself sends nothing.
    expect(mockUploads).not.toHaveBeenCalled();
    expect(api.progressPhotoCalls).toEqual(["list"]);
    expect(mockBack).toHaveBeenCalled();
  });

  it("saves older photos under the photo's EXIF day, or the day picked (Brad, 15 Dec)", async () => {
    const { storage, render } = setup();
    mockCapture.mockImplementation(async (pose: ProgressPhotoPose) =>
      photo(pose),
    );
    const s = render(<AddProgressPhotosContainer />);
    expect(s.getByTestId("add-photos-date").props.children).toMatch(/^Today, /);

    // A library photo with an EXIF date moves the set to that day.
    mockExif.day = "2026-06-01";
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photo-slot-front"));
    });
    expect(s.getByTestId("add-photos-date").props.children).toBe("1 Jun 2026");

    // The athlete picks a day; later EXIF dates don't override it.
    fireEvent.press(s.getByTestId("add-photos-date-picker"));
    fireEvent(s.getByTestId("add-photos-date-picker-drawer-native"), "change", {
      nativeEvent: { timestamp: new Date(2026, 4, 20, 12).getTime() },
    });
    fireEvent.press(s.getByTestId("add-photos-date-picker-drawer-confirm"));
    expect(s.getByTestId("add-photos-date").props.children).toBe("20 May 2026");

    // A future day can't be set.
    fireEvent.press(s.getByTestId("add-photos-date-picker"));
    fireEvent(s.getByTestId("add-photos-date-picker-drawer-native"), "change", {
      nativeEvent: { timestamp: Date.now() + 5 * 86_400_000 },
    });
    fireEvent.press(s.getByTestId("add-photos-date-picker-drawer-confirm"));
    expect(s.getByTestId("add-photos-date").props.children).toBe("20 May 2026");

    mockExif.day = "2026-06-03";
    for (const pose of ["side", "back"] as const) {
      await act(async () => {
        fireEvent.press(s.getByTestId(`add-photo-slot-${pose}`));
      });
    }
    expect(s.getByTestId("add-photos-date").props.children).toBe("20 May 2026");
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photos-save"));
    });
    expect(storage.getPendingProgressPhotoSets(USER)[0]?.takenOn).toBe(
      "2026-05-20",
    );
  });

  it("shows that day's weight", async () => {
    const { storage, render } = setup();
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    storage.cacheBodyTrend(USER, [
      { date: iso, weightKg: 82.4, bodyFat: null },
    ]);
    const s = render(<AddProgressPhotosContainer />);
    await waitFor(() => expect(s.getByText("82.4 kg")).toBeTruthy());
  });

  it("asks coached athletes once to share photos with their coaches", async () => {
    const { storage, render } = setup();
    storage.cacheProgressPhotos(USER, {
      ...EMPTY_PROGRESS_PHOTOS,
      photoSharing: {
        needsPrompt: true,
        coaches: [{ trainerId: "t1", name: "Ana", sharing: false }],
        consentVersion: "v0",
        copy: "",
      },
    });
    // Keep the cached status (the in-memory server has no coaches).
    jest
      .spyOn(InMemoryApiAdapter.prototype, "getProgressPhotos")
      .mockResolvedValue({
        ok: false,
        error: { kind: "api", code: "unauthorized", message: "no" },
      });
    mockCapture.mockImplementation(async (pose: ProgressPhotoPose) =>
      photo(pose),
    );
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const s = render(<AddProgressPhotosContainer />);
    for (const pose of ["front", "side", "back"] as const) {
      await act(async () => {
        fireEvent.press(s.getByTestId(`add-photo-slot-${pose}`));
      });
    }
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photos-save"));
    });
    expect(alert).toHaveBeenCalledWith(
      "Share progress photos with your coaches",
      "Share your progress photos with your coaches. Only your current coaches can see them, and they lose access when coaching ends.",
      expect.any(Array),
      { cancelable: false, onDismiss: expect.any(Function) },
    );
    // Outside tap or Android back answers nothing, so it never declines.
    act(() => alert.mock.calls[0]![3]!.onDismiss!());
    expect(storage.getPendingMutations()).toEqual([]);
    expect(
      storage.getCachedProgressPhotos(USER)?.sharingPromptAnsweredFor ?? [],
    ).toEqual([]);
    const buttons = alert.mock.calls[0]![2]!;
    act(() => void buttons.find((b) => b.text === "Share")!.onPress!());
    expect(storage.getPendingMutations()[0]?.endpoint).toBe(
      "/users/me/progress-photos/sharing",
    );
    act(() => void buttons.find((b) => b.text === "Not now")!.onPress!());
    expect(
      storage.getCachedProgressPhotos(USER)?.sharingPromptAnsweredFor,
    ).toEqual(["t1"]);
  });

  it("says so when a photo can't be used, and ignores a cancelled pick", async () => {
    const { storage, render } = setup();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    mockCapture
      .mockRejectedValueOnce(new Error("bridge"))
      .mockResolvedValueOnce(null);
    const s = render(<AddProgressPhotosContainer />);
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photo-slot-front"));
    });
    expect(alert).toHaveBeenCalledWith(
      "Something went wrong",
      "We couldn't use that photo. Please try again.",
      expect.any(Array),
      expect.anything(),
    );
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photo-slot-front"));
    });
    expect(s.getByText("Add 3 more to save")).toBeTruthy();
    fireEvent.press(s.getByTestId("add-photos-back"));
    expect(mockBack).toHaveBeenCalled();
    expect(storage.getPendingProgressPhotoSets(USER)).toEqual([]);
  });

  it("reports a failed save and stays", async () => {
    const { storage, render } = setup();
    mockCapture.mockImplementation(async (pose: ProgressPhotoPose) =>
      photo(pose),
    );
    jest
      .spyOn(storage, "savePendingProgressPhotoSet")
      .mockImplementation(() => {
        throw new Error("disk full");
      });
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const s = render(<AddProgressPhotosContainer />);
    for (const pose of ["front", "side", "back"] as const) {
      await act(async () => {
        fireEvent.press(s.getByTestId(`add-photo-slot-${pose}`));
      });
    }
    await act(async () => {
      fireEvent.press(s.getByTestId("add-photos-save"));
    });
    expect(alert).toHaveBeenCalledWith(
      "Something went wrong",
      "We couldn't save your photos. Please try again.",
      expect.any(Array),
      expect.anything(),
    );
    expect(mockBack).not.toHaveBeenCalled();
  });
});

describe("ProgressPhotoViewerContainer (Y3c)", () => {
  it("shows the chosen set and pose with weight, body fat and change vs latest", async () => {
    const { api, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4, 14.8),
      serverSet("s2", "2026-10-11", 81.9, 15.1),
      serverSet("s3", "2026-09-27", null),
    ];
    mockParams.setId = "s2";
    mockParams.pose = "side";
    const s = render(<ProgressPhotoViewerContainer />);
    await waitFor(() => expect(s.getByText("Side · 11 Oct 2026")).toBeTruthy());
    expect(s.getByText("81.9 kg")).toBeTruthy();
    expect(s.getByText("15.1%")).toBeTruthy();
    expect(s.getByText("−0.5 kg")).toBeTruthy();
    expect(s.getByTestId("photo-viewer-image").props.source.cacheKey).toBe(
      "s2-side",
    );

    fireEvent.press(s.getByTestId("photo-viewer-dropdown"));
    fireEvent.press(s.getByTestId("photo-viewer-pose-Back"));
    expect(s.getByText("Back · 11 Oct 2026")).toBeTruthy();
    fireEvent.press(s.getByTestId("photo-viewer-date-s1"));
    expect(s.getByText("Back · 25 Oct 2026")).toBeTruthy();
    expect(s.getByText("Latest")).toBeTruthy();
    expect(s.queryByTestId("photo-viewer-listbox")).toBeNull();

    fireEvent.press(s.getByTestId("photo-viewer-dropdown"));
    fireEvent.press(s.getByTestId("photo-viewer-date-s3"));
    expect(s.getAllByText("—")).toHaveLength(3);

    fireEvent.press(s.getByTestId("photo-viewer-add"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/progress-photos-add");
    fireEvent.press(s.getByTestId("photo-viewer-close"));
    expect(mockBack).toHaveBeenCalled();
  });

  it("deletes a set after a confirm, then shows the next one", async () => {
    const { api, storage, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", 81.9),
    ];
    mockParams.setId = "s1";
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const s = render(<ProgressPhotoViewerContainer />);
    await waitFor(() =>
      expect(s.getByText("Front · 25 Oct 2026")).toBeTruthy(),
    );
    // Delete is in the dropdown (PER-184); it closes under the confirm.
    fireEvent.press(s.getByTestId("photo-viewer-dropdown"));
    fireEvent.press(s.getByTestId("photo-viewer-delete"));
    expect(s.queryByTestId("photo-viewer-listbox")).toBeNull();
    expect(alert.mock.calls[0]![0]).toBe("Delete these photos?");
    expect(alert.mock.calls[0]![1]).toBe(
      "The front, side and back photos from 25 Oct will be deleted.",
    );
    const del = alert.mock.calls[0]![2]!.find((b) => b.text === "Delete")!;
    act(() => void del.onPress!());
    expect(storage.getPendingMutations()[0]).toMatchObject({
      method: "DELETE",
      endpoint: "/users/me/progress-photos/s1",
    });
    await waitFor(() =>
      expect(s.getByText("Front · 11 Oct 2026")).toBeTruthy(),
    );

    // Deleting the last set closes the viewer.
    fireEvent.press(s.getByTestId("photo-viewer-dropdown"));
    fireEvent.press(s.getByTestId("photo-viewer-delete"));
    act(
      () =>
        void alert.mock.calls[1]![2]!.find((b) => b.text === "Delete")!
          .onPress!(),
    );
    expect(mockBack).toHaveBeenCalled();
  });

  it("changes the shown set's day, re-sorts it and queues the change (Brad, 15 Dec)", async () => {
    const { api, storage, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", 81.9),
    ];
    mockParams.setId = "s1";
    const s = render(<ProgressPhotoViewerContainer />);
    await waitFor(() =>
      expect(s.getByText("Front · 25 Oct 2026")).toBeTruthy(),
    );
    fireEvent.press(s.getByTestId("photo-viewer-dropdown"));
    fireEvent.press(s.getByTestId("photo-viewer-date-picker"));
    fireEvent(
      s.getByTestId("photo-viewer-date-picker-drawer-native"),
      "change",
      {
        nativeEvent: { timestamp: new Date(2026, 5, 1, 12).getTime() },
      },
    );
    fireEvent.press(s.getByTestId("photo-viewer-date-picker-drawer-confirm"));
    await waitFor(() => expect(s.getByText("Front · 1 Jun 2026")).toBeTruthy());
    expect(s.queryByTestId("photo-viewer-listbox")).toBeNull();
    const [patch] = storage.getPendingMutations();
    expect(patch).toMatchObject({
      method: "PATCH",
      endpoint: "/users/me/progress-photos/s1",
    });
    expect(JSON.parse(patch!.payload)).toEqual({ takenOn: "2026-06-01" });
    // Now older than s2: s2 is the latest.
    expect(
      storage.getCachedProgressPhotos(USER)?.sets.map((x) => x.id),
    ).toEqual(["s2", "s1"]);
    expect(s.getByText("+0.5 kg")).toBeTruthy();
  });

  it("keeps showing a phone set that uploaded while open, under its server id", async () => {
    const { api, render } = setup();
    api.progressPhotoSets = [
      serverSet("s1", "2026-10-25", 82.4),
      serverSet("s2", "2026-10-11", 81.9),
    ];
    recordUploadedPhotoSet("local-xyz", "s2");
    mockParams.setId = "local-xyz";
    const s = render(<ProgressPhotoViewerContainer />);
    await waitFor(() =>
      expect(s.getByText("Front · 11 Oct 2026")).toBeTruthy(),
    );
  });

  it("stays portrait: landscape is only for the compare's Side by side", async () => {
    mockOrientation.length = 0;
    const { render } = setup();
    const s = render(<ProgressPhotoViewerContainer />);
    s.unmount();
    expect(mockOrientation).toEqual([]);
    await act(async () => {});
  });

  it("renders an empty viewer with no photos", async () => {
    const { render } = setup();
    const s = render(<ProgressPhotoViewerContainer />);
    expect(s.getByLabelText("No photos")).toBeTruthy();
    // The empty viewer never opens its dropdown, so there is no Delete.
    fireEvent.press(s.getByTestId("photo-viewer-dropdown"));
    expect(s.queryByTestId("photo-viewer-delete")).toBeNull();
    fireEvent.press(s.getByTestId("photo-viewer-add"));
    expect(mockPush).toHaveBeenLastCalledWith("/(app)/progress-photos-add");
    fireEvent.press(s.getByTestId("photo-viewer-close"));
    expect(mockBack).toHaveBeenCalled();
    await act(async () => {});
  });
});

describe("view helpers", () => {
  it("formats signed weight changes and reads pose params", () => {
    expect(signedWeight(-0.5, "kg")).toBe("−0.5 kg");
    expect(signedWeight(0.3, "kg")).toBe("+0.3 kg");
    expect(signedWeight(0.01, "kg")).toBe("0.0 kg");
    expect(signedWeight(1, "lb")).toBe("+2.2 lb");
    expect(poseFromLabel("Side")).toBe("side");
    expect(poseFromLabel("back")).toBe("back");
    expect(poseFromLabel(undefined)).toBe("front");
  });
});
