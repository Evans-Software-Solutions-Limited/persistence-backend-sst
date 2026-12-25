import type { ReactElement } from "react";

import { coachPartsScenes } from "./coachParts";
import { componentsScenes } from "./components";
import { frameScenes } from "./frame";
import { historyScenes } from "./history";
import { messagesScenes } from "./messages";
import { partsScenes } from "./parts";
import { settingsScenes } from "./settings";
import { sharedScenes } from "./shared";
import { trainScenes } from "./train";
import { youScenes } from "./you";

export type Scene = {
  render: () => ReactElement;
  /** Drawn over the coach's violet glow. */
  coach?: boolean;
};

/** One file per area, so sessions converting different areas don't meet. */
export const scenes: Readonly<Record<string, Scene>> = {
  ...coachPartsScenes,
  ...componentsScenes,
  ...frameScenes,
  ...historyScenes,
  ...messagesScenes,
  ...partsScenes,
  ...settingsScenes,
  ...sharedScenes,
  ...trainScenes,
  ...youScenes,
};
