import { StayDark } from "@/ui/components/StayDark";
import { CoachWorkoutLibraryContainer } from "@/ui/containers/CoachWorkoutLibraryContainer";

export default function WorkoutLibraryRoute() {
  // Old page, never drawn for light mode (PER-261).
  return (
    <StayDark>
      <CoachWorkoutLibraryContainer />
    </StayDark>
  );
}
