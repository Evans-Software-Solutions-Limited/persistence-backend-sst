import type {
  LegacyPanGesture,
  PanGesture,
} from "react-native-gesture-handler";

/**
 * The pan `react-native-reanimated-carousel` hands to `onConfigurePanGesture`.
 *
 * The carousel (4.0.3) builds it with `Gesture.Pan()`, but its types import
 * `PanGesture`, which Gesture Handler 3 re-used for its new hook API. The object
 * is still the builder, so this only corrects the type.
 */
export function carouselPan(gesture: PanGesture): LegacyPanGesture {
  return gesture as unknown as LegacyPanGesture;
}
