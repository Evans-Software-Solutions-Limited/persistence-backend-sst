import { useEffect, useState } from "react";
import type { BodyPaths } from "./types";

let loaded: BodyPaths | null = null;

/** How the art is fetched (its own chunk); swapped in tests. */
export const bodyPathsLoader = {
  load: (): Promise<BodyPaths> =>
    import("./bodyPaths").then((m) => m.BODY_PATHS),
};

/** Tests only: forget the loaded art so the next map fetches it again. */
export function resetBodyPathsForTest() {
  loaded = null;
}

/**
 * The path data, loaded the first time a map is drawn (about 90 KB). A failed
 * fetch (offline, or a deploy replaced the chunk) isn't kept: it tries again
 * when the browser comes back online, and on the next mount.
 */
export function useBodyPaths(): BodyPaths | null {
  const [paths, setPaths] = useState(loaded);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (paths) return;
    let live = true;
    const retry = () => setAttempt((a) => a + 1);
    bodyPathsLoader.load().then(
      (p) => {
        loaded = p;
        if (live) setPaths(loaded);
      },
      () => {
        if (live) window.addEventListener("online", retry, { once: true });
      },
    );
    return () => {
      live = false;
      window.removeEventListener("online", retry);
    };
  }, [paths, attempt]);
  return paths;
}
