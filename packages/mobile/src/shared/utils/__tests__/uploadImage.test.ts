import * as ImageManipulator from "expo-image-manipulator";
import { readLocalFile } from "../localFile";
import {
  MAX_UPLOAD_BYTES,
  UPLOAD_MAX_ATTEMPTS,
  UploadImageStepError,
  UploadImageTooLargeError,
  compressImageForUpload,
  type UploadImageDeps,
} from "../uploadImage";

jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(),
  SaveFormat: { JPEG: "jpeg" },
}));
jest.mock("../localFile", () => ({ readLocalFile: jest.fn() }));

/**
 * A fake encoder: the output's byte size is a function of the requested
 * edge and quality, so the helper's retries can be watched reaching the
 * budget. Mirrors the real manipulator's result shape.
 */
function fakeEncoder(
  sizeOf: (edge: number | null, quality: number) => number,
  source = { width: 3024, height: 4032 },
) {
  const calls: { actions: unknown[]; quality: number }[] = [];
  const sizes = new Map<string, number>();
  let n = 0;
  const deps: UploadImageDeps = {
    manipulate: jest.fn(async (_uri, actions, options) => {
      calls.push({ actions, quality: options.compress });
      const resize = (
        actions[0] as { resize: { width?: number; height?: number } }
      )?.resize;
      const edge = resize ? (resize.height ?? resize.width ?? null) : null;
      // Report the encoded size like the manipulator does.
      const scale = edge ? edge / Math.max(source.width, source.height) : 1;
      const out = `file:///out-${n++}.jpg`;
      sizes.set(out, sizeOf(edge, options.compress));
      return {
        uri: out,
        width: Math.round(source.width * scale),
        height: Math.round(source.height * scale),
      };
    }),
    read: jest.fn(async (uri: string) => ({ size: sizes.get(uri)! }) as Blob),
  };
  return { deps, calls };
}

describe("compressImageForUpload", () => {
  it("keeps the path's own size and quality when the first encode fits", async () => {
    const { deps, calls } = fakeEncoder(() => 400_000);
    const out = await compressImageForUpload(
      { uri: "file:///in.heic", width: 3024, height: 4032 },
      { maxEdge: 2048, quality: 0.85 },
      deps,
    );
    expect(calls).toEqual([
      { actions: [{ resize: { height: 2048 } }], quality: 0.85 },
    ]);
    expect(deps.manipulate).toHaveBeenCalledWith(
      "file:///in.heic",
      [{ resize: { height: 2048 } }],
      { compress: 0.85, format: "jpeg" },
    );
    expect(out).toMatchObject({
      uri: "file:///out-0.jpg",
      width: 1536,
      height: 2048,
      bytes: 400_000,
      quality: 0.85,
    });
    expect(out.blob.size).toBe(400_000);
  });

  it("steps quality down, then the edge, until the photo is at most 800 KB", async () => {
    // Bytes grow with edge² and quality: 2048 px at 0.85 is ~2 MB.
    const { deps, calls } = fakeEncoder((edge, q) =>
      Math.round(((edge ?? 4032) / 2048) ** 2 * q * 2_400_000),
    );
    const out = await compressImageForUpload(
      { uri: "file:///in.jpg", width: 3024, height: 4032 },
      { maxEdge: 2048, quality: 0.85 },
      deps,
    );
    expect(out.bytes).toBeLessThanOrEqual(MAX_UPLOAD_BYTES);
    expect(calls.map((c) => c.quality)).toEqual([
      0.85, 0.75, 0.65, 0.55, 0.5, 0.5,
    ]);
    // Quality floors at 0.5, then the long edge shrinks (0.8×).
    expect(calls.at(-1)!.actions).toEqual([{ resize: { height: 1638 } }]);
    expect(out.quality).toBe(0.5);
    // Every encode starts from the original, never a compressed copy.
    for (const call of (deps.manipulate as jest.Mock).mock.calls) {
      expect(call[0]).toBe("file:///in.jpg");
    }
  });

  it("never upscales: a small photo starts at its own size and only shrinks", async () => {
    const { deps, calls } = fakeEncoder(
      (edge) => ((edge ?? 640) >= 640 ? 900_000 : 300_000),
      { width: 640, height: 480 },
    );
    const out = await compressImageForUpload(
      { uri: "file:///small.jpg", width: 640, height: 480 },
      { maxEdge: 2048, quality: 0.5 },
      deps,
    );
    // First encode: no resize at all (already inside the cap).
    expect(calls[0]!.actions).toEqual([]);
    // Then 0.8 × its OWN long edge (512), not 0.8 × 2048.
    expect(calls[1]!.actions).toEqual([{ resize: { width: 512 } }]);
    for (const c of calls) {
      const r = (c.actions[0] as { resize?: { width?: number } })?.resize;
      if (r?.width) expect(r.width).toBeLessThanOrEqual(640);
    }
    expect(out.bytes).toBe(300_000);
  });

  it("square fit: the avatar's square, capped at the crop's own size", async () => {
    const big = fakeEncoder(() => 100_000);
    await compressImageForUpload(
      { uri: "file:///crop.jpg" },
      { maxEdge: 512, quality: 0.8, fit: "square" },
      big.deps,
    );
    // Unknown crop size: the 512 × 512 the avatar has always used.
    expect(big.calls[0]!.actions).toEqual([
      { resize: { width: 512, height: 512 } },
    ]);

    const small = fakeEncoder(() => 100_000, { width: 300, height: 300 });
    await compressImageForUpload(
      { uri: "file:///crop.jpg", width: 300, height: 300 },
      { maxEdge: 512, quality: 0.8, fit: "square" },
      small.deps,
    );
    expect(small.calls[0]!.actions).toEqual([
      { resize: { width: 300, height: 300 } },
    ]);
  });

  it("with no size: probes with a no-resize encode, then caps the PORTRAIT long edge", async () => {
    // A 3024 × 4032 photo. A blind width cap made it 1600 × 2133.
    const { deps, calls } = fakeEncoder(() => 10);
    const out = await compressImageForUpload(
      { uri: "file:///x", width: 0, height: null },
      { maxEdge: 1600, quality: 0.8 },
      deps,
    );
    expect(calls.map((c) => c.actions)).toEqual([
      [],
      [{ resize: { height: 1600 } }],
    ]);
    expect(Math.max(out.width, out.height)).toBeLessThanOrEqual(1600);
    expect(out).toMatchObject({ width: 1200, height: 1600 });
    // Every encode is from the original.
    for (const call of (deps.manipulate as jest.Mock).mock.calls) {
      expect(call[0]).toBe("file:///x");
    }
  });

  it("with no size: a small screenshot is NOT upscaled; the probe is the upload", async () => {
    // A 750 × 1334 screenshot. A blind width cap made it 1600 × 2846.
    const { deps, calls } = fakeEncoder(() => 200_000, {
      width: 750,
      height: 1334,
    });
    const out = await compressImageForUpload(
      { uri: "file:///shot.png" },
      { maxEdge: 1600, quality: 0.8 },
      deps,
    );
    expect(calls).toEqual([{ actions: [], quality: 0.8 }]);
    expect(out).toMatchObject({ width: 750, height: 1334, bytes: 200_000 });
  });

  it("with no size: a small photo over budget steps quality, then its OWN edge", async () => {
    const { deps, calls } = fakeEncoder(
      (edge) => ((edge ?? 1334) >= 1334 ? 900_000 : 100_000),
      { width: 750, height: 1334 },
    );
    const out = await compressImageForUpload(
      { uri: "file:///shot.png" },
      { maxEdge: 1600, quality: 0.5 },
      deps,
    );
    // Probe (reused as the first attempt), then 0.8 × 1334, never 1600.
    expect(calls.map((c) => c.actions)).toEqual([
      [],
      [{ resize: { height: 1067 } }],
    ]);
    expect(out.bytes).toBe(100_000);
  });

  it("with no size anywhere (manipulator reports none): falls back to the width cap", async () => {
    const deps: UploadImageDeps = {
      manipulate: jest.fn(async () => ({ uri: "file:///o.jpg" })),
      read: jest.fn(async () => ({ size: 10 }) as Blob),
    };
    await compressImageForUpload(
      { uri: "file:///x" },
      { maxEdge: 1600, quality: 0.8 },
      deps,
    );
    expect((deps.manipulate as jest.Mock).mock.calls.map((c) => c[1])).toEqual([
      [],
      [{ resize: { width: 1600 } }],
    ]);
  });

  it("honours a custom byte budget", async () => {
    const { deps, calls } = fakeEncoder((_e, q) => (q > 0.6 ? 200 : 100));
    const out = await compressImageForUpload(
      { uri: "file:///x", width: 100, height: 100 },
      { maxEdge: 100, quality: 0.8, maxBytes: 150 },
      deps,
    );
    expect(calls.map((c) => c.quality)).toEqual([0.8, 0.7, 0.6]);
    expect(out.bytes).toBe(100);
  });

  it("throws when nothing fits, after a bounded number of encodes", async () => {
    const { deps, calls } = fakeEncoder(() => 5_000_000);
    await expect(
      compressImageForUpload(
        { uri: "file:///huge", width: 4000, height: 3000 },
        { maxEdge: 2048, quality: 0.85 },
        deps,
      ),
    ).rejects.toEqual(expect.any(UploadImageTooLargeError));
    expect(calls).toHaveLength(UPLOAD_MAX_ATTEMPTS);
    const err = await compressImageForUpload(
      { uri: "file:///huge", width: 4000, height: 3000 },
      { maxEdge: 2048, quality: 0.85 },
      fakeEncoder(() => 5_000_000).deps,
    ).catch((e: unknown) => e);
    expect((err as UploadImageTooLargeError).bytes).toBe(5_000_000);
    expect((err as Error).message).toContain("5000000");
  });

  it("reports 0 for dimensions the manipulator leaves out", async () => {
    const deps: UploadImageDeps = {
      manipulate: jest.fn(async () => ({ uri: "file:///o.jpg" })),
      read: jest.fn(async () => ({ size: 1 }) as Blob),
    };
    const out = await compressImageForUpload(
      { uri: "file:///x" },
      { maxEdge: 10, quality: 0.8 },
      deps,
    );
    expect(out).toMatchObject({ width: 0, height: 0, bytes: 1 });
  });

  it("uses expo-image-manipulator and readLocalFile by default", async () => {
    (ImageManipulator.manipulateAsync as jest.Mock).mockResolvedValue({
      uri: "file:///default.jpg",
      width: 10,
      height: 10,
    });
    (readLocalFile as jest.Mock).mockResolvedValue({ size: 42 });
    const out = await compressImageForUpload(
      { uri: "file:///in", width: 10, height: 10 },
      { maxEdge: 2048, quality: 0.85 },
    );
    expect(ImageManipulator.manipulateAsync).toHaveBeenCalledWith(
      "file:///in",
      [],
      { compress: 0.85, format: "jpeg" },
    );
    expect(readLocalFile).toHaveBeenCalledWith("file:///default.jpg");
    expect(out.bytes).toBe(42);
  });

  it("an Android { uri, size } read is measured and kept as the upload file", async () => {
    const ref = { uri: "file:///cache/ImageManipulator/a.jpg", size: 300_000 };
    const out = await compressImageForUpload(
      { uri: "file:///cache/ImagePicker/a.jpg", width: 4000, height: 3000 },
      { maxEdge: 1600, quality: 0.8 },
      {
        manipulate: async () => ({ uri: ref.uri, width: 1600, height: 1200 }),
        read: async () => ref,
      },
    );
    expect(out.bytes).toBe(300_000);
    expect(out.blob).toBe(ref);
  });
});

describe("compressImageForUpload: a failure names its step (Android debugging)", () => {
  const ok = { uri: "file:///out.jpg", width: 100, height: 100 };

  it("encode: the manipulator couldn't decode the picked photo", async () => {
    const err = await compressImageForUpload(
      { uri: "content://media/1", width: 100, height: 100 },
      { maxEdge: 1600, quality: 0.8 },
      {
        manipulate: async () => {
          throw new Error("Loading bitmap failed");
        },
        read: async () => ({ size: 1 }) as Blob,
      },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UploadImageStepError);
    expect((err as UploadImageStepError).step).toBe("encode");
    expect((err as Error).message).toBe(
      "encode failed (content): Loading bitmap failed",
    );
    expect((err as UploadImageStepError).cause).toBeInstanceOf(Error);
  });

  it("probe: the no-size encode failed", async () => {
    await expect(
      compressImageForUpload(
        { uri: "/no/scheme.jpg" },
        { maxEdge: 1600, quality: 0.8 },
        {
          manipulate: async () => {
            throw "native";
          },
          read: async () => ({ size: 1 }) as Blob,
        },
      ),
    ).rejects.toThrow("probe failed (path): native");
  });

  it("read: the encoded file couldn't be read", async () => {
    await expect(
      compressImageForUpload(
        { uri: "file:///in.jpg", width: 100, height: 100 },
        { maxEdge: 1600, quality: 0.8 },
        {
          manipulate: async () => ok,
          read: async () => {
            throw new TypeError("Network request failed");
          },
        },
      ),
    ).rejects.toThrow("read failed (file): Network request failed");
  });
});
