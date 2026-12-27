import {
  FuelScreen,
  HistoryScreen,
  HomeScreen,
  LoadoutScreen,
  MealprintScreen,
  RecordScreen,
} from "./AthleteScreens";
import { CoachScreen, CoachWebsite } from "./CoachScreens";
import { ScannedScreen, SnapScreen } from "./FoodScreens";
import { InviteScreen } from "./TogetherScreens";
import "./screens.css";

/** Fetched as one file, after the page (see Phone.tsx). */
export const SCREENS = {
  home: HomeScreen,
  fuel: FuelScreen,
  scanned: ScannedScreen,
  snap: SnapScreen,
  mealprint: MealprintScreen,
  history: HistoryScreen,
  record: RecordScreen,
  loadout: LoadoutScreen,
  coach: CoachScreen,
  invite: InviteScreen,
  CoachWebsite,
};
