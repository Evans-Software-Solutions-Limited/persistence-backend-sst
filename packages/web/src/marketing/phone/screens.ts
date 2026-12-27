import {
  FuelScreen,
  HistoryScreen,
  HomeScreen,
  LoadoutScreen,
  MealprintScreen,
  RecordScreen,
  TotalsScreen,
} from "./AthleteScreens";
import { CoachScreen, CoachWebsite } from "./CoachScreens";
import { InviteScreen, JoinScreen, StartScreen } from "./TogetherScreens";
import "./screens.css";

/** Fetched as one file, after the page (see Phone.tsx). */
export const SCREENS = {
  home: HomeScreen,
  fuel: FuelScreen,
  totals: TotalsScreen,
  mealprint: MealprintScreen,
  history: HistoryScreen,
  record: RecordScreen,
  loadout: LoadoutScreen,
  coach: CoachScreen,
  join: JoinScreen,
  invite: InviteScreen,
  start: StartScreen,
  CoachWebsite,
};
