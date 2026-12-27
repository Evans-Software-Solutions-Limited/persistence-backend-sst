import { useIsFocused } from "expo-router";
import type { ReactNode } from "react";
import { View } from "@tamagui/core";

import { ModeStatusBar } from "@/ui/theme/AppMode";
import { ColourMode } from "@/ui/theme/ColourMode";
import { ScreenBackground } from "./ScreenBackground";

/**
 * A whole route that's dark in both modes: the photo viewer and photo compare.
 * It brings its own page and glow, because the navigator's follow the mode,
 * and dark's status bar, which it gives back when it closes or another page
 * opens over it. For a dark window inside an ordinary page use
 * `<ColourMode mode="dark">`, which leaves the status bar alone.
 */
export function StayDark({ children }: { children: ReactNode }) {
  const isFocused = useIsFocused();
  return (
    <ColourMode mode="dark">
      {isFocused ? <ModeStatusBar mode="dark" /> : null}
      <View flex={1} backgroundColor="$bg">
        <ScreenBackground>{children}</ScreenBackground>
      </View>
    </ColourMode>
  );
}
