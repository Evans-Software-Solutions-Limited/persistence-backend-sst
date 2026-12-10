import * as ImageManipulator from "expo-image-manipulator";
import { resizeToLongEdge, type ResizeAction } from "./image";
import { readLocalFile, type UploadFile } from "./localFile";

/**
 * spec-12.6 (T-12.6.3, PER-163): every user photo the app uploads is a JPEG
 * of at most {@link MAX_UPLOAD_BYTES}.
 *
 * Each upload path keeps its own size and quality (a progress photo is still a
 * 2048 px JPEG at 0.85, a form photo 1600 px at 0.8), so the first encode is
 * exactly what that path did before. Only when that file is still over budget
 * does this step the quality down, then the long edge, re-encoding from the
 * ORIGINAL each time (never re-compressing a compressed copy), until it fits.
 *
 * Sizes come from {@link resizeToLongEdge}: the long edge is capped and the
 * photo is never upscaled. Callers pass the picker's width and height when
 * they have them. When they don't (a form photo kept as a bare URI in a
 * draft), the first encode is a no-resize one at the path's quality: the
 * manipulator reports the real size, and if the photo is already inside the
 * cap and the budget that encode is the upload (no extra work); otherwise the
 * long-edge steps run from the original with the size now known. Only if the
 * manipulator can't report a size either does it fall back to capping the
 * width, as {@link resizeToLongEdge} documents. (A blind width cap upscaled
 * small screenshots and let portrait photos past the long-edge cap.)
 */

/** The ceiling for any user photo upload: 800 KB (decimal, the stricter). */
export const MAX_UPLOAD_BYTES = 800 * 1000;

/** Quality is stepped down by this much per retry... */
export const UPLOAD_QUALITY_STEP = 0.1;
/** ...but never below this; after it, the long edge shrinks instead. */
export const UPLOAD_MIN_QUALITY = 0.5;
/** Each long-edge retry keeps this share of the previous edge. */
export const UPLOAD_EDGE_STEP = 0.8;
/** Encodes before giving up. 12 takes a 2048 px photo down to ~430 px. */
export const UPLOAD_MAX_ATTEMPTS = 12;

/**
 * - `longEdge` (default): cap the long edge, keep the aspect ratio.
 * - `square`: a fixed square (the profile picture, already cropped 1:1 by the
 *   picker's `aspect: [1, 1]`). Capped at the crop's own size when known.
 */
export type UploadFit = "longEdge" | "square";

export type UploadImageOptions = {
  /** The path's long-edge (or square side) cap in px. */
  maxEdge: number;
  /** The path's JPEG quality for the first encode (0–1). */
  quality: number;
  fit?: UploadFit;
  /** Defaults to {@link MAX_UPLOAD_BYTES}. */
  maxBytes?: number;
};

export type UploadImageSource = {
  uri: string;
  width?: number | null;
  height?: number | null;
};

export type PreparedUploadImage = {
  /** The JPEG on the phone, ready to upload. */
  uri: string;
  /** 0 when the manipulator didn't report it. */
  width: number;
  height: number;
  bytes: number;
  /**
   * The file itself, already read to measure it: a Blob on iOS, a
   * `{ uri, size }` reference on Android (see `readLocalFile`).
   */
  blob: UploadFile;
  /** The quality the kept encode used. */
  quality: number;
};

type ManipulateAction =
  | ResizeAction
  | { resize: { width: number; height: number } };

export type UploadImageDeps = {
  manipulate: (
    uri: string,
    actions: ManipulateAction[],
    options: { compress: number; format: ImageManipulator.SaveFormat },
  ) => Promise<{ uri: string; width?: number; height?: number }>;
  /** Read the encoded file (to measure it). Throws if unreadable/empty. */
  read: (uri: string) => Promise<UploadFile>;
};

const defaultDeps: UploadImageDeps = {
  manipulate: (uri, actions, options) =>
    ImageManipulator.manipulateAsync(uri, actions, options),
  read: readLocalFile,
};

/** Which step of {@link compressImageForUpload} failed. */
export type UploadImageStep = "probe" | "encode" | "read";

/**
 * A manipulator or file-read failure, naming the step and the kind of URI
 * (`file`, `content`, `ph`...) so a device log says where it broke. The
 * original error is kept as `cause`.
 */
export class UploadImageStepError extends Error {
  constructor(
    readonly step: UploadImageStep,
    uri: string,
    readonly cause: unknown,
  ) {
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(uri)?.[1] ?? "path";
    const reason = cause instanceof Error ? cause.message : String(cause);
    super(`${step} failed (${scheme}): ${reason}`);
    this.name = "UploadImageStepError";
  }
}

async function step<T>(
  name: UploadImageStep,
  uri: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (err) {
    throw new UploadImageStepError(name, uri, err);
  }
}

/** Thrown when even the smallest encode is over the budget. */
export class UploadImageTooLargeError extends Error {
  constructor(readonly bytes: number) {
    super(`Photo is still ${bytes} bytes after compression`);
    this.name = "UploadImageTooLargeError";
  }
}

function usable(n: number | null | undefined): n is number {
  return typeof n === "number" && Number.isFinite(n) && n > 0;
}

function actionsFor(
  fit: UploadFit,
  width: number | null | undefined,
  height: number | null | undefined,
  edge: number,
): ManipulateAction[] {
  if (fit === "square") {
    const side =
      usable(width) && usable(height)
        ? Math.min(edge, Math.max(width, height))
        : edge;
    return [{ resize: { width: side, height: side } }];
  }
  return resizeToLongEdge(width ?? 0, height ?? 0, edge);
}

/** Round to 2 dp so 0.85 - 0.1 is 0.75, not 0.7499999. */
const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Encode `source` as a JPEG no bigger than `maxBytes` (800 KB by default).
 * See the file header for the steps. Throws {@link UploadImageTooLargeError}
 * if nothing fits after {@link UPLOAD_MAX_ATTEMPTS} encodes, and
 * {@link UploadImageStepError} (naming the step) when the manipulator or the
 * file read fails.
 */
export async function compressImageForUpload(
  source: UploadImageSource,
  options: UploadImageOptions,
  overrides: Partial<UploadImageDeps> = {},
): Promise<PreparedUploadImage> {
  const deps: UploadImageDeps = { ...defaultDeps, ...overrides };
  const fit = options.fit ?? "longEdge";
  const maxBytes = options.maxBytes ?? MAX_UPLOAD_BYTES;
  let quality = options.quality;
  let width = source.width;
  let height = source.height;
  let known = usable(width) && usable(height);
  // A probe encode whose result can stand as the first attempt.
  let reuse: Awaited<ReturnType<UploadImageDeps["manipulate"]>> | null = null;

  if (!known && fit === "longEdge") {
    const probe = await step("probe", source.uri, () =>
      deps.manipulate(source.uri, [], {
        compress: quality,
        format: ImageManipulator.SaveFormat.JPEG,
      }),
    );
    if (usable(probe.width) && usable(probe.height)) {
      width = probe.width;
      height = probe.height;
      known = true;
      // Inside the cap: exactly what the first long-edge attempt would make.
      if (Math.max(width, height) <= options.maxEdge) reuse = probe;
    }
  }

  // Never upscale: a known photo smaller than the cap starts at its own size,
  // so a later edge step genuinely shrinks it.
  let edge = known
    ? Math.min(options.maxEdge, Math.max(width as number, height as number))
    : options.maxEdge;
  let lastBytes = 0;

  for (let attempt = 0; attempt < UPLOAD_MAX_ATTEMPTS; attempt++) {
    const out =
      reuse ??
      (await step("encode", source.uri, () =>
        deps.manipulate(source.uri, actionsFor(fit, width, height, edge), {
          compress: quality,
          format: ImageManipulator.SaveFormat.JPEG,
        }),
      ));
    reuse = null;
    const blob = await step("read", out.uri, () => deps.read(out.uri));
    lastBytes = blob.size;
    if (blob.size <= maxBytes) {
      return {
        uri: out.uri,
        width: out.width ?? 0,
        height: out.height ?? 0,
        bytes: blob.size,
        blob,
        quality,
      };
    }
    if (quality > UPLOAD_MIN_QUALITY) {
      quality = Math.max(
        UPLOAD_MIN_QUALITY,
        round2(quality - UPLOAD_QUALITY_STEP),
      );
    } else {
      edge = Math.max(1, Math.round(edge * UPLOAD_EDGE_STEP));
    }
  }
  throw new UploadImageTooLargeError(lastBytes);
}
