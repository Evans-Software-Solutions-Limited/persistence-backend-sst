import { useEffect, useRef, useState } from "react";
import type { ClientPhoto } from "./types";

/**
 * Images cached by photo id, not by their view link (PER-138). A coach's
 * link lasts 5 minutes and changes on every read, so the browser's own cache
 * never hits; this keeps each photo once per session as an object URL. A
 * photo only shows while the server still lists it, so a refusal (coaching
 * ended, sharing off) hides cached images too.
 *
 * The cache is least-recently-used and reference-counted: every mounted
 * tile holds its photo, and only photos no tile holds are evicted (and their
 * object URLs revoked) once more than `MAX_CACHED` are kept. A photo on
 * screen is never revoked, however many are on screen.
 */

export const MAX_CACHED = 150;

type Entry = { url: string; refs: number };

const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<string>>();

/** Mark as most recently used (Map order is insertion order). */
function touch(id: string, entry: Entry) {
  cache.delete(id);
  cache.set(id, entry);
}

/** Evict the least recently used photos no mounted tile holds. */
function prune() {
  for (const [id, entry] of cache) {
    if (cache.size <= MAX_CACHED) return;
    if (entry.refs > 0) continue;
    cache.delete(id);
    URL.revokeObjectURL(entry.url);
  }
}

function acquire(id: string): string | null {
  const entry = cache.get(id);
  if (!entry) return null;
  entry.refs += 1;
  touch(id, entry);
  return entry.url;
}

function release(id: string) {
  const entry = cache.get(id);
  if (entry) entry.refs = Math.max(0, entry.refs - 1);
  prune();
}

function load(id: string, url: string): Promise<string> {
  const running = inflight.get(id);
  if (running) return running;
  const p = fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`photo ${res.status}`);
      return res.blob();
    })
    .then((blob) => {
      const objectUrl = URL.createObjectURL(blob);
      // Not pruned here: the tile that asked takes its reference first.
      cache.set(id, { url: objectUrl, refs: 0 });
      return objectUrl;
    })
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

/** For tests: forget every cached photo. */
export function clearPhotoCache(): void {
  for (const entry of cache.values()) URL.revokeObjectURL(entry.url);
  cache.clear();
  inflight.clear();
}

/**
 * The `src` to show for a photo: the cached copy (held while the tile is
 * mounted); null while it loads (the tile shows its placeholder); the view
 * link itself if it couldn't be fetched as a file (the `<img>` then tries it
 * directly). Only a new photo id loads again: a refreshed link for the same
 * photo keeps the cached copy.
 */
export function usePhotoSrc(photo: ClientPhoto | null): string | null {
  const id = photo?.id ?? null;
  const url = photo?.url ?? null;
  const urlRef = useRef(url);
  useEffect(() => {
    urlRef.current = url;
  });
  const [held, setHeld] = useState<{ id: string; src: string } | null>(null);
  const [failedId, setFailedId] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    let holding = false;
    // A hit shows straight from the cache (see the render below); holding it
    // here keeps it from being evicted while this tile is mounted.
    if (acquire(id)) {
      holding = true;
    } else if (urlRef.current) {
      load(id, urlRef.current).then(
        () => {
          if (!live) {
            // Deferred, so mounted tiles waiting on the same load take
            // their reference before anything is pruned.
            queueMicrotask(prune);
            return;
          }
          const src = acquire(id);
          if (src) {
            holding = true;
            setHeld({ id, src });
          } else {
            // Evicted before this tile could hold it: use the view link.
            setFailedId(id);
          }
        },
        () => {
          if (live) setFailedId(id);
        },
      );
    }
    return () => {
      live = false;
      if (holding) release(id);
    };
  }, [id]);

  if (!id) return null;
  if (held?.id === id) return held.src;
  return cache.get(id)?.url ?? (failedId === id ? url : null);
}
