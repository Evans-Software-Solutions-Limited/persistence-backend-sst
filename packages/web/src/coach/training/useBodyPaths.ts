import { useEffect, useState } from "react";
import type { BodyPaths } from "./types";

let loaded: BodyPaths | null = null;

/** The path data, loaded the first time a map is drawn (about 90 KB). */
export function useBodyPaths(): BodyPaths | null {
  const [paths, setPaths] = useState(loaded);
  useEffect(() => {
    if (paths) return;
    let live = true;
    void import("./bodyPaths").then((m) => {
      loaded = m.BODY_PATHS;
      if (live) setPaths(loaded);
    });
    return () => {
      live = false;
    };
  }, [paths]);
  return paths;
}
