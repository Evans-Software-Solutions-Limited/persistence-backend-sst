import type { ReactElement } from "react";

import { historyScenes } from "./history";
import { settingsScenes } from "./settings";
import { sharedScenes } from "./shared";
import { trainScenes } from "./train";
import { workoutScenes } from "./workouts";

export type Scene = {
  render: () => ReactElement;
  /** Drawn over the coach's violet glow. */
  coach?: boolean;
};

/** One file per area, so sessions converting different areas don't meet. */
export const scenes: Readonly<Record<string, Scene>> = {
  ...historyScenes,
  ...settingsScenes,
  ...sharedScenes,
  ...trainScenes,
  ...workoutScenes,
};
