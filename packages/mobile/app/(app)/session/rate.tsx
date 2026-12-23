import { RateWorkoutContainer } from "@/ui/containers/onePhone/OnePhoneRatingContainer";

/**
 * Workout rating modal route — `/(app)/session/rate`. Pushed on top of
 * the active-session screen on Complete, before the Summary. Captures
 * the 1-10 difficulty rating + workout notes, then fires
 * `completeSessionCommand` and replaces with the Summary.
 *
 * A workout logged for partners on this phone hands it over for each
 * partner's rating first (PER-254).
 *
 * Spec: specs/05-active-session/requirements.md STORY-006
 */
export default function WorkoutRatingRoute() {
  return <RateWorkoutContainer />;
}
