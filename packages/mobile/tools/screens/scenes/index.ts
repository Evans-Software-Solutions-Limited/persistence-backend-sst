import type { ReactElement } from "react";

import { accountScenes } from "./account";
import { coachClientScenes } from "./coachClient";
import { coachLibraryScenes } from "./coachLibrary";
import { coachPartsScenes } from "./coachParts";
import { coachTodayScenes } from "./coachToday";
import { coachWorkScenes } from "./coachWork";
import { componentsScenes } from "./components";
import { frameScenes } from "./frame";
import { fuelScenes } from "./fuel";
import { fuelPlansScenes } from "./fuelPlans";
import { historyScenes } from "./history";
import { partsScenes } from "./parts";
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
  ...accountScenes,
  ...coachClientScenes,
  ...coachLibraryScenes,
  ...coachPartsScenes,
  ...coachTodayScenes,
  ...coachWorkScenes,
  ...componentsScenes,
  ...frameScenes,
  ...fuelScenes,
  ...fuelPlansScenes,
  ...historyScenes,
  ...partsScenes,
  ...settingsScenes,
  ...sharedScenes,
  ...trainScenes,
  ...workoutScenes,
};
