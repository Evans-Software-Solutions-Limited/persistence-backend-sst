import type { ReactElement } from "react";

import { accountScenes } from "./account";
import { coachClientScenes } from "./coachClient";
import { coachLibraryScenes } from "./coachLibrary";
import { coachPartsScenes } from "./coachParts";
import { coachTodayScenes } from "./coachToday";
import { coachWorkScenes } from "./coachWork";
import { componentsScenes } from "./components";
import { finishScenes } from "./finish";
import { frameScenes } from "./frame";
import { fuelScenes } from "./fuel";
import { fuelPlansScenes } from "./fuelPlans";
import { gapsScenes } from "./gaps";
import { gymScenes } from "./gyms";
import { historyScenes } from "./history";
import { loggingScenes } from "./logging";
import { messagesScenes } from "./messages";
import { partsScenes } from "./parts";
import { settingsScenes } from "./settings";
import { sharedScenes } from "./shared";
import { togetherScenes } from "./together";
import { trainScenes } from "./train";
import { youScenes } from "./you";
import { workoutScenes } from "./workouts";

export type Scene = {
  render: () => ReactElement;
  /** Drawn over the coach's violet glow. */
  coach?: boolean;
};

/** One file per area, so sessions converting different areas don't meet. */
export const scenes: Readonly<Record<string, Scene>> = {
  ...accountScenes,
  ...coachClientScenes,
  ...coachLibraryScenes,
  ...coachPartsScenes,
  ...coachTodayScenes,
  ...coachWorkScenes,
  ...componentsScenes,
  ...finishScenes,
  ...frameScenes,
  ...fuelScenes,
  ...fuelPlansScenes,
  ...gapsScenes,
  ...gymScenes,
  ...historyScenes,
  ...loggingScenes,
  ...messagesScenes,
  ...partsScenes,
  ...settingsScenes,
  ...sharedScenes,
  ...togetherScenes,
  ...trainScenes,
  ...youScenes,
  ...workoutScenes,
};
