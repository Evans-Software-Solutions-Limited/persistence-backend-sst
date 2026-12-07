import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import {
  cleanup,
  fireEvent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { ClientPage } from "../clients/ClientPage";
import {
  PHOTOS_REFRESH_MS,
  PhotosApiContext,
  photosKey,
  type PhotosApi,
} from "../photos/api";
import { clearPhotoCache } from "../photos/usePhotoSrc";
import type { ClientPhotos } from "../photos/types";
import {
  CLIENT_ID,
  apiError,
  currentPath,
  fakeApi,
  renderCoach,
  setOnline,
} from "./helpers";
import { photoSet } from "./photosFixtures";

const PATH = "/coach/clients/:clientId/:tab?";
const ROUTE = `/coach/clients/${CLIENT_ID}/photos`;

const CANVAS: ClientPhotos = {
  asOf: "2026-10-27T09:00:00.000Z",
  sets: [
    photoSet("s26", "2026-10-26", {
      weight: { kg: 82.4, measuredAt: "2026-10-26T07:00:00.000Z" },
      bodyFat: { percentage: 14.5, measuredAt: "2026-10-26T07:00:00.000Z" },
    }),
    photoSet("s19", "2026-10-19", {
      weight: { kg: 82.0, measuredAt: "2026-10-19T07:00:00.000Z" },
    }),
    photoSet("s12", "2026-10-12"),
    photoSet("s05", "2026-10-05"),
    photoSet("s28", "2026-09-28"),
    photoSet("s15", "2026-09-15", {
      weight: { kg: 80.2, measuredAt: "2026-09-15T07:00:00.000Z" },
      bodyFat: { percentage: 15.2, measuredAt: "2026-09-15T07:00:00.000Z" },
    }),
  ],
};

function open(clientPhotos: PhotosApi["clientPhotos"]) {
  const photos = { clientPhotos: vi.fn(clientPhotos) };
  // The tab sets its own `retry` (refusals are never retried); keep the
  // retries it does make instant here.
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  const utils = renderCoach(
    <PhotosApiContext.Provider value={photos}>
      <ClientPage />
    </PhotosApiContext.Provider>,
    { route: ROUTE, path: PATH, api: fakeApi(), queryClient },
  );
  return { ...utils, photos };
}

/** The image inside a labelled tile, if it has loaded. */
const imgIn = (label: string, nth = 0) =>
  screen.getAllByRole("img", { name: label })[nth]!.querySelector("img");

const strip = () => document.querySelector(".photos-strip")?.textContent;

type FakeResponse = { ok: boolean; status: number; blob: () => Promise<Blob> };
let fetchMock: Mock<() => Promise<FakeResponse>>;

beforeEach(() => {
  setOnline(true);
  clearPhotoCache();
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:photo-${++n}`);
  URL.revokeObjectURL = vi.fn();
  fetchMock = vi.fn(
    async (): Promise<FakeResponse> => ({
      ok: true,
      status: 200,
      blob: async () => new Blob(["jpg"]),
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  setOnline(true);
});

describe("Client → Photos (C3.4a)", () => {
  it("shows sets by date and compares the first and latest front photos", async () => {
    const { photos } = open(async () => CANVAS);
    expect(await screen.findByText("6 sets · every 1–2 weeks")).toBeTruthy();
    expect(photos.clientPhotos).toHaveBeenCalledWith(CLIENT_ID);
    expect(
      screen.getByRole("tab", { name: "Photos" }).getAttribute("aria-selected"),
    ).toBe("true");
    const grid = screen.getByRole("region", { name: "Photo sets" });
    for (const d of [
      "26 Oct",
      "19 Oct",
      "12 Oct",
      "5 Oct",
      "28 Sep",
      "15 Sep",
    ]) {
      expect(within(grid).getByText(d)).toBeTruthy();
    }
    expect(within(grid).getAllByRole("img", { name: "Front" })).toHaveLength(6);
    // The compared sets are marked.
    expect(
      screen
        .getByRole("button", { name: "26 Oct: compare" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen
        .getByRole("button", { name: "15 Sep: compare" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    const cmp = screen.getByRole("region", { name: "Compare" });
    expect(
      within(cmp).getByRole("img", { name: "Front · 15 Sep" }),
    ).toBeTruthy();
    expect(
      within(cmp).getByRole("img", { name: "Front · 26 Oct" }),
    ).toBeTruthy();
    expect(within(cmp).getByText("80.2")).toBeTruthy();
    expect(within(cmp).getByText("→82.4")).toBeTruthy();
    expect(within(cmp).getByText("15.2")).toBeTruthy();
    expect(within(cmp).getByText("→14.5")).toBeTruthy();
    expect(within(cmp).getByText("6")).toBeTruthy();
    expect(within(cmp).getByText("wk")).toBeTruthy();
    // Images load once by photo id, from the view link, as cached copies.
    await waitFor(() =>
      expect(imgIn("Front · 26 Oct")?.getAttribute("src")).toMatch(/^blob:/),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "https://media.example/s26/front.jpg?sig=1",
    );
  });

  it("has pose tabs only: no date pickers and no compare-view select (PER-206)", async () => {
    open(async () => CANVAS);
    await screen.findByText("6 sets · every 1–2 weeks");
    const cmp = screen.getByRole("region", { name: "Compare" });
    expect(within(cmp).queryByRole("combobox")).toBeNull();
    expect(screen.queryByLabelText("Earlier date")).toBeNull();
    expect(screen.queryByLabelText("Later date")).toBeNull();
    expect(screen.queryByLabelText("Compare view")).toBeNull();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(
      within(cmp)
        .getAllByRole("tab")
        .map((tab) => tab.textContent),
    ).toEqual(["Front", "Side", "Back"]);
  });

  it("switches pose and compares any two dates picked from the sets", async () => {
    open(async () => CANVAS);
    await screen.findByText("6 sets · every 1–2 weeks");
    fireEvent.click(screen.getByRole("tab", { name: "Side" }));
    expect(screen.getByRole("img", { name: "Side · 15 Sep" })).toBeTruthy();
    const pressed = () =>
      screen
        .getAllByRole("button", { pressed: true })
        .map((b) => b.getAttribute("aria-label"));

    // First pick: it compares with the latest.
    fireEvent.click(screen.getByRole("button", { name: "19 Oct: compare" }));
    expect(screen.getByRole("img", { name: "Side · 19 Oct" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Side · 26 Oct" })).toBeTruthy();
    expect(strip()).toBe("82.0→82.4Weight kg–→14.5Body fat %1wkApart");

    // Next pick: it replaces the latest and keeps 19 Oct, older first.
    fireEvent.click(screen.getByRole("button", { name: "28 Sep: compare" }));
    expect(screen.getByRole("img", { name: "Side · 28 Sep" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Side · 19 Oct" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Side · 26 Oct" })).toBeNull();
    expect(pressed()).toEqual(["19 Oct: compare", "28 Sep: compare"]);
    expect(strip()).toBe("–→82.0Weight kg–→–Body fat %3wkApart");

    // A set already compared changes nothing.
    fireEvent.click(screen.getByRole("button", { name: "19 Oct: compare" }));
    expect(pressed()).toEqual(["19 Oct: compare", "28 Sep: compare"]);

    // The latest swaps in for 19 Oct, the one picked before the last.
    fireEvent.click(screen.getByRole("button", { name: "26 Oct: compare" }));
    expect(pressed()).toEqual(["26 Oct: compare", "28 Sep: compare"]);
    expect(strip()).toBe("–→82.4Weight kg–→14.5Body fat %4wkApart");
  });

  it("falls back to the first and latest when a refresh drops a compared set", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let sets = CANVAS.sets;
    const { photos } = open(async () => ({ ...CANVAS, sets }));
    await screen.findByText("6 sets · every 1–2 weeks");
    fireEvent.click(screen.getByRole("button", { name: "19 Oct: compare" }));
    fireEvent.click(screen.getByRole("button", { name: "12 Oct: compare" }));
    // The client deletes 12 Oct, the last pick: the default pair shows.
    sets = CANVAS.sets.filter((s) => s.id !== "s12");
    photos.clientPhotos.mockClear();
    await vi.advanceTimersByTimeAsync(PHOTOS_REFRESH_MS);
    await waitFor(() => expect(photos.clientPhotos).toHaveBeenCalled());
    await screen.findByText("5 sets · every 1–2 weeks");
    expect(screen.getByRole("img", { name: "Front · 15 Sep" })).toBeTruthy();
    // A new pick pairs with the newer of the shown pair.
    fireEvent.click(screen.getByRole("button", { name: "5 Oct: compare" }));
    expect(screen.getByRole("img", { name: "Front · 5 Oct" })).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "Compare" })).getByRole("img", {
        name: "Front · 26 Oct",
      }),
    ).toBeTruthy();
  });

  it("with one set shows it and says compare needs two dates", async () => {
    open(async () => ({ ...CANVAS, sets: [CANVAS.sets[0]!] }));
    expect(await screen.findByText("1 set")).toBeTruthy();
    expect(screen.getByRole("img", { name: "Front · 26 Oct" })).toBeTruthy();
    expect(
      screen.getByText("Compare needs two dates. Sam has one set so far."),
    ).toBeTruthy();
    expect(screen.queryByLabelText("Compare view")).toBeNull();
  });

  it("no photos yet", async () => {
    open(async () => ({ asOf: CANVAS.asOf, sets: [] }));
    expect(await screen.findByText("No photos yet")).toBeTruthy();
    expect(
      screen.getByText(
        "Sam's front, side and back photos show here by date once they add some.",
      ),
    ).toBeTruthy();
  });

  it("the client hasn't shared photos yet", async () => {
    open(async () => {
      throw apiError(403, { code: "photo_sharing_not_granted" });
    });
    expect(
      await screen.findByText("Sam hasn't shared photos with you"),
    ).toBeTruthy();
  });

  it("the photos switch is off, with a way to settings", async () => {
    open(async () => {
      throw apiError(403, { code: "photos_off" });
    });
    expect(await screen.findByText("Photos are off for Sam")).toBeTruthy();
    fireEvent.click(screen.getByRole("link", { name: "Open settings" }));
    expect(currentPath()).toBe(`/coach/clients/${CLIENT_ID}/settings`);
  });

  it("coaching ended replaces photos already shown", async () => {
    let ended = false;
    const { queryClient } = open(async () => {
      if (ended) throw apiError(403, { code: "not_your_client" });
      return CANVAS;
    });
    await screen.findByText("6 sets · every 1–2 weeks");
    ended = true;
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    expect(await screen.findByText("Coaching has ended")).toBeTruthy();
    expect(
      screen.getByText("You can no longer see Sam's photos."),
    ).toBeTruthy();
    expect(screen.queryByText("6 sets · every 1–2 weeks")).toBeNull();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
  });

  it("offline: keeps what was loaded, with the images already viewed", async () => {
    let offline = false;
    const { queryClient } = open(async () => {
      if (offline) throw apiError(0, null, true);
      return CANVAS;
    });
    await screen.findByText("6 sets · every 1–2 weeks");
    await waitFor(() =>
      expect(imgIn("Front · 26 Oct")?.getAttribute("src")).toMatch(/^blob:/),
    );
    offline = true;
    setOnline(false);
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    expect(
      await screen.findByText(/Offline · showing Sam's photos as of/),
    ).toBeTruthy();
    expect(imgIn("Front · 26 Oct")?.getAttribute("src")).toMatch(/^blob:/);
  });

  it("offline with nothing loaded, and other failures, can be retried", async () => {
    setOnline(false);
    let answer: "offline" | "boom" | "ok" = "offline";
    const { photos } = open(async () => {
      if (answer === "offline") throw apiError(0, null, true);
      if (answer === "boom") throw apiError(500, { message: "boom" });
      return CANVAS;
    });
    expect(
      await screen.findByText(
        "You're offline. Sam's photos load when you're back online.",
      ),
    ).toBeTruthy();
    // Failures other than a refusal are retried (3 times) before showing.
    expect(photos.clientPhotos).toHaveBeenCalledTimes(4);
    setOnline(true);
    answer = "boom";
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByText("We couldn't load Sam's photos."),
    ).toBeTruthy();
    answer = "ok";
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("6 sets · every 1–2 weeks")).toBeTruthy();
  });

  it("a refusal shows its state at once, with no retries", async () => {
    const { photos } = open(async () => {
      throw apiError(403, { code: "photos_off" });
    });
    expect(await screen.findByText("Photos are off for Sam")).toBeTruthy();
    expect(photos.clientPhotos).toHaveBeenCalledTimes(1);
  });

  it("the coach's own account pending deletion is a failure, not coaching ended", async () => {
    open(async () => {
      throw apiError(403, {
        code: "account_deleted",
        message: "Your account is scheduled for deletion.",
      });
    });
    expect(
      await screen.findByText("We couldn't load Sam's photos."),
    ).toBeTruthy();
    expect(screen.queryByText("Coaching has ended")).toBeNull();
  });

  it("re-reads every 4 minutes so view links stay fresh, keeping images by photo id", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let sig = 1;
    const { photos } = open(async () => ({
      ...CANVAS,
      sets: CANVAS.sets.map((s) => ({
        ...s,
        photos: s.photos.map((p) => ({ ...p, url: `${p.url}&n=${sig}` })),
      })),
    }));
    await screen.findByText("6 sets · every 1–2 weeks");
    await waitFor(() =>
      expect(imgIn("Front · 26 Oct")?.getAttribute("src")).toMatch(/^blob:/),
    );
    const before = imgIn("Front · 26 Oct")?.getAttribute("src");
    const fetched = fetchMock.mock.calls.length;
    sig = 2;
    await vi.advanceTimersByTimeAsync(PHOTOS_REFRESH_MS + 10);
    await waitFor(() => expect(photos.clientPhotos).toHaveBeenCalledTimes(2));
    // Same photo, new link: the cached copy stays and nothing downloads again.
    expect(imgIn("Front · 26 Oct")?.getAttribute("src")).toBe(before);
    expect(fetchMock.mock.calls.length).toBe(fetched);
  });

  it("falls back to the view link when a photo can't be fetched as a file", async () => {
    fetchMock.mockImplementation(async () => ({
      ok: false,
      status: 403,
      blob: async () => new Blob([]),
    }));
    open(async () => CANVAS);
    await screen.findByText("6 sets · every 1–2 weeks");
    await waitFor(() =>
      expect(imgIn("Front · 26 Oct")?.getAttribute("src")).toBe(
        "https://media.example/s26/front.jpg?sig=1",
      ),
    );
  });
});

describe("a refusal sticks (PER-160)", () => {
  it("loaded, then refused, then offline: still refused, never the old photos", async () => {
    let answer: "ok" | "ended" | "offline" = "ok";
    const { queryClient, photos } = open(async () => {
      if (answer === "ended") throw apiError(403, { code: "not_your_client" });
      if (answer === "offline") throw apiError(0, null, true);
      return CANVAS;
    });
    await screen.findByText("6 sets · every 1–2 weeks");
    answer = "ended";
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    expect(await screen.findByText("Coaching has ended")).toBeTruthy();
    // Offline now: the next read fails, but the old photos must not come back.
    answer = "offline";
    setOnline(false);
    const before = photos.clientPhotos.mock.calls.length;
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    await waitFor(() =>
      expect(photos.clientPhotos.mock.calls.length).toBeGreaterThan(before),
    );
    expect(screen.getByText("Coaching has ended")).toBeTruthy();
    expect(screen.queryByText("6 sets · every 1–2 weeks")).toBeNull();
    expect(screen.queryByText(/Offline · showing Sam's photos/)).toBeNull();
    expect(screen.queryAllByRole("img")).toHaveLength(0);
    // A server failure doesn't bring them back either.
    setOnline(true);
    answer = "ok";
    photos.clientPhotos.mockImplementation(async () => {
      throw apiError(500, { message: "boom" });
    });
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    expect(screen.getByText("Coaching has ended")).toBeTruthy();
    expect(screen.queryByText("6 sets · every 1–2 weeks")).toBeNull();
    // Only a read that succeeds replaces the refusal.
    photos.clientPhotos.mockImplementation(async () => CANVAS);
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    expect(await screen.findByText("6 sets · every 1–2 weeks")).toBeTruthy();
    expect(screen.queryByText("Coaching has ended")).toBeNull();
  });

  it("an older 200 that lands after a newer refusal doesn't bring photos back", async () => {
    let late: ((p: ClientPhotos) => void) | null = null;
    let n = 0;
    const { queryClient } = open(() => {
      n += 1;
      if (n === 1) return Promise.resolve(CANVAS);
      if (n === 2) return new Promise<ClientPhotos>((res) => (late = res));
      return Promise.reject(apiError(403, { code: "not_your_client" }));
    });
    await screen.findByText("6 sets · every 1–2 weeks");
    // A slow read starts, then a newer one is refused.
    void queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    await waitFor(() => expect(late).not.toBeNull());
    await queryClient.refetchQueries({ queryKey: photosKey(CLIENT_ID) });
    expect(await screen.findByText("Coaching has ended")).toBeTruthy();
    // The older read answers 200 last.
    late!(CANVAS);
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.getByText("Coaching has ended")).toBeTruthy();
    expect(screen.queryByText("6 sets · every 1–2 weeks")).toBeNull();
  });
});
