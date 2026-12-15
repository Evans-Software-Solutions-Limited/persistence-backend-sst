import { useEffect } from "react";
import { useNavigation } from "expo-router";

/**
 * Turns off the swipe back to the previous screen while `on` (Brad, 15 Dec:
 * a drag on the photo compare's wipe sent him back a screen). The screen's
 * own back button still works. Back on as soon as `on` goes false.
 */
export function useNoBackSwipeWhile(on: boolean): void {
  const navigation = useNavigation();
  useEffect(() => {
    navigation.setOptions({ gestureEnabled: !on });
  }, [navigation, on]);
}
