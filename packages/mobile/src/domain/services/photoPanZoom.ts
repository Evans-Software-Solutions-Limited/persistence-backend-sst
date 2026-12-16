/**
 * Moving a progress photo inside its frame (the compare's landscape Side by
 * side view, Brad 15 Dec: "the image doesn't fit the screen perfectly so it
 * would be nice to be able to review the images"). The photo covers its
 * frame; a drag moves it so the cropped part comes into view, a pinch zooms
 * it, and it never pulls away from an edge to show a gap.
 *
 * Each helper is a worklet so the gesture can call it on the UI thread.
 */

export type FrameSize = { width: number; height: number };

/** The closest the photo can zoom in. */
export const PHOTO_MAX_ZOOM = 4;

/**
 * The photo's size when it just covers the frame: one side matches the
 * frame, the other overflows it. `aspect` is the photo's width / height;
 * an unknown or broken aspect falls back to the frame's own.
 */
export function coverSize(frame: FrameSize, aspect: number): FrameSize {
  "worklet";
  if (!(aspect > 0) || !(frame.width > 0) || !(frame.height > 0))
    return { width: frame.width, height: frame.height };
  if (frame.width / frame.height > aspect)
    return { width: frame.width, height: frame.width / aspect };
  return { width: frame.height * aspect, height: frame.height };
}

/**
 * How far the photo can move from the centre along one axis before an edge
 * would come inside the frame: half of what overflows at this zoom.
 */
export function panLimit(photo: number, zoom: number, frame: number): number {
  "worklet";
  return Math.max(0, (photo * zoom - frame) / 2);
}

/** A move held to within ±`limit`. */
export function clampPan(value: number, limit: number): number {
  "worklet";
  return Math.min(limit, Math.max(-limit, value));
}

/** A zoom held between the fitted photo (1) and `PHOTO_MAX_ZOOM`. */
export function clampZoom(zoom: number): number {
  "worklet";
  return Math.min(PHOTO_MAX_ZOOM, Math.max(1, zoom));
}
