import { Text } from "react-native";

import { renderInLight } from "../../__tests__/test-utils";
import RecipesScreen from "../(app)/fuel/recipes";
import WorkoutLibraryRoute from "../(app)/workouts/library";
import { usePalette } from "@/ui/theme/ColourMode";
import { darkColours } from "@/ui/theme/colours";

function MockPage() {
  return <Text style={{ color: usePalette().color.$text }}>Page</Text>;
}
jest.mock("expo-router", () => ({ useIsFocused: () => true }));
jest.mock("@/ui/containers/RecipesLibraryContainer", () => ({
  RecipesLibraryContainer: () => <MockPage />,
}));
jest.mock("@/ui/containers/CoachWorkoutLibraryContainer", () => ({
  CoachWorkoutLibraryContainer: () => <MockPage />,
}));

it.each([
  ["recipes", RecipesScreen],
  ["workout library", WorkoutLibraryRoute],
])("the old %s page stays dark in a light app (PER-261)", (_, Route) => {
  const view = renderInLight(<Route />);
  expect(view.getByText("Page").props.style.color).toBe(darkColours.$text);
});
