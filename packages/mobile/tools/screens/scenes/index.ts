import type { ReactElement } from "react";

import { coachPartsScenes } from "./coachParts";
import { componentsScenes } from "./components";
import { finishScenes } from "./finish";
import { frameScenes } from "./frame";
import { gymScenes } from "./gyms";
import { historyScenes } from "./history";
import { loggingScenes } from "./logging";
import { partsScenes } from "./parts";
import { settingsScenes } from "./settings";
import { sharedScenes } from "./shared";
import { trainScenes } from "./train";

export type Scene = {
  render: () => ReactElement;
  /** Drawn over the coach's violet glow. */
  coach?: boolean;
};

/** One file per area, so sessions converting different areas don't meet. */
export const scenes: Readonly<Record<string, Scene>> = {
  ...coachPartsScenes,
  ...componentsScenes,
  ...finishScenes,
  ...frameScenes,
  ...gymScenes,
  ...historyScenes,
  ...loggingScenes,
  ...partsScenes,
  ...settingsScenes,
  ...sharedScenes,
  ...trainScenes,
};
