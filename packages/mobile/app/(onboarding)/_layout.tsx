import { Stack } from "expo-router";
import { usePalette } from "@/ui/theme";
import { screenBackgroundLayout } from "@/ui/components/ScreenBackground";

// PER-167: the shared canvas glow behind every onboarding page (athlete cyan).
const SCREEN_LAYOUT = screenBackgroundLayout("athlete");

export default function OnboardingLayout() {
  const { color } = usePalette();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        animation: "slide_from_right",
        gestureEnabled: false,
        contentStyle: { backgroundColor: color.$bg },
      }}
      screenLayout={SCREEN_LAYOUT}
    />
  );
}
