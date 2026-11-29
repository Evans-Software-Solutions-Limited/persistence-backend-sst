import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import {
  MAX_CACHED,
  clearPhotoCache,
  usePhotoSrc,
} from "../photos/usePhotoSrc";
import type { ClientPhoto } from "../photos/types";

/** PER-138: the photo cache is LRU, reference-counted and reloads on demand. */

function photo(id: string, sig = 1): ClientPhoto {
  return {
    id,
    pose: "front",
    bytes: 1,
    width: null,
    height: null,
    url: `https://media.example/${id}.jpg?sig=${sig}`,
    expiresAt: "2099-01-01T00:00:00.000Z",
  };
}

function Tile({ p }: { p: ClientPhoto }) {
  const src = usePhotoSrc(p);
  return <img data-testid={p.id} src={src ?? undefined} alt="" />;
}

function Tiles({ ids, sig = 1 }: { ids: string[]; sig?: number }) {
  return (
    <>
      {ids.map((id) => (
        <Tile key={id} p={photo(id, sig)} />
      ))}
    </>
  );
}

const ids = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => `${prefix}${i}`);

const srcOf = (id: string) =>
  document.querySelector(`[data-testid="${id}"]`)?.getAttribute("src") ?? null;

type FakeResponse = { ok: boolean; blob: () => Promise<Blob> };
let fetchMock: Mock<(url: string) => Promise<FakeResponse>>;
let revoked: string[];

beforeEach(() => {
  clearPhotoCache();
  let n = 0;
  revoked = [];
  URL.createObjectURL = vi.fn(() => `blob:photo-${++n}`);
  URL.revokeObjectURL = vi.fn((u: string) => {
    revoked.push(u);
  });
  fetchMock = vi.fn(
    async (): Promise<FakeResponse> => ({
      ok: true,
      blob: async () => new Blob(["jpg"]),
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("usePhotoSrc (PER-138)", () => {
  it("keeps every on-screen photo past the cap while more load", async () => {
    const shown = ids("a", MAX_CACHED + 15);
    const view = render(<Tiles ids={shown} />);
    await waitFor(() =>
      expect(shown.every((id) => srcOf(id)?.startsWith("blob:"))).toBe(true),
    );
    const before = shown.map(srcOf);
    // More photos load on top (another 20 tiles mounted).
    view.rerender(<Tiles ids={[...shown, ...ids("b", 20)]} />);
    await waitFor(() =>
      expect(ids("b", 20).every((id) => srcOf(id)?.startsWith("blob:"))).toBe(
        true,
      ),
    );
    expect(shown.map(srcOf)).toEqual(before);
    expect(revoked).toEqual([]);
    // A refreshed link for the same photos downloads nothing again.
    const fetched = fetchMock.mock.calls.length;
    view.rerender(<Tiles ids={shown} sig={2} />);
    expect(shown.map(srcOf)).toEqual(before);
    expect(fetchMock.mock.calls.length).toBe(fetched);
  });

  it("evicts least-recently-used photos no tile holds, and reloads one when it's shown again", async () => {
    const first = render(<Tiles ids={["old"]} />);
    await waitFor(() => expect(srcOf("old")).toMatch(/^blob:/));
    const oldSrc = srcOf("old")!;
    first.unmount();
    // Enough other photos come and go to push it out.
    const others = render(<Tiles ids={ids("c", MAX_CACHED)} />);
    await waitFor(() => expect(srcOf(`c${MAX_CACHED - 1}`)).toMatch(/^blob:/));
    others.unmount();
    expect(revoked).toEqual([oldSrc]);
    const calls = fetchMock.mock.calls.filter(([u]) => u.includes("/old."));
    expect(calls).toHaveLength(1);
    render(<Tiles ids={["old"]} />);
    await waitFor(() => expect(srcOf("old")).toMatch(/^blob:/));
    expect(srcOf("old")).not.toBe(oldSrc);
    expect(
      fetchMock.mock.calls.filter(([u]) => u.includes("/old.")),
    ).toHaveLength(2);
  });

  it("a cache hit counts as recent use", async () => {
    const a = render(<Tiles ids={["keep", "drop"]} />);
    await waitFor(() => expect(srcOf("drop")).toMatch(/^blob:/));
    const dropSrc = srcOf("drop")!;
    a.unmount();
    // Show "keep" again (a hit), so "drop" is now the least recently used.
    const b = render(<Tiles ids={["keep"]} />);
    b.unmount();
    const c = render(<Tiles ids={ids("d", MAX_CACHED - 1)} />);
    await waitFor(() => expect(srcOf(`d${MAX_CACHED - 2}`)).toMatch(/^blob:/));
    c.unmount();
    expect(revoked).toContain(dropSrc);
    expect(
      fetchMock.mock.calls.filter(([u]) => u.includes("/keep.")),
    ).toHaveLength(1);
    render(<Tiles ids={["keep"]} />);
    expect(srcOf("keep")).toMatch(/^blob:/);
    expect(
      fetchMock.mock.calls.filter(([u]) => u.includes("/keep.")),
    ).toHaveLength(1);
  });

  it("a load shared with a tile that left still shows on the tile that stayed", async () => {
    // Fill the cache with photos on screen, so a new photo nobody holds
    // would be the first to go.
    const full = ids("e", MAX_CACHED);
    const view = render(<Tiles ids={full} />);
    await waitFor(() =>
      expect(full.every((id) => srcOf(id)?.startsWith("blob:"))).toBe(true),
    );
    let finish: () => void = () => {};
    fetchMock.mockImplementationOnce(
      () =>
        new Promise<FakeResponse>((resolve) => {
          finish = () =>
            resolve({ ok: true, blob: async () => new Blob(["jpg"]) });
        }),
    );
    // Two tiles of the same photo wait on one download; the first leaves.
    function Pair({ both }: { both: boolean }) {
      return (
        <>
          <Tiles ids={full} />
          {both && <Tile key="left" p={photo("shared")} />}
          <span data-testid="stay-wrap">
            <Tile key="stay" p={photo("shared")} />
          </span>
        </>
      );
    }
    view.rerender(<Pair both />);
    view.rerender(<Pair both={false} />);
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    await waitFor(() =>
      expect(
        document
          .querySelector('[data-testid="stay-wrap"] img')
          ?.getAttribute("src"),
      ).toMatch(/^blob:/),
    );
    expect(
      fetchMock.mock.calls.filter(([u]) => u.includes("/shared.")),
    ).toHaveLength(1);
    expect(revoked).toEqual([]);
  });
});
