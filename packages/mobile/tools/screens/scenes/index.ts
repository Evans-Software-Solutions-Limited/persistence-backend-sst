import type { ReactElement } from "react";

import { accountScenes } from "./account";
import { coachPartsScenes } from "./coachParts";
import { componentsScenes } from "./components";
import { frameScenes } from "./frame";
import { historyScenes } from "./history";
import { partsScenes } from "./parts";
import { settingsScenes } from "./settings";
import { sharedScenes } from "./shared";
import { togetherScenes } from "./together";
import { trainScenes } from "./train";
import { workoutScenes } from "./workouts";

export type Scene = {
  render: () => ReactElement;
  /** Drawn over the coach's violet glow. */
  coach?: boolean;
};

/** One file per area, so sessions converting different areas don't meet. */
export const scenes: Readonly<Record<string, Scene>> = {
  ...accountScenes,
  ...coachPartsScenes,
  ...componentsScenes,
  ...frameScenes,
  ...historyScenes,
  ...partsScenes,
  ...settingsScenes,
  ...sharedScenes,
  ...togetherScenes,
  ...trainScenes,
  ...workoutScenes,
};
