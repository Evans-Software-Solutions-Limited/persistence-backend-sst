import { Stack } from "expo-router";
import { usePalette } from "../../src/ui/theme";
import { authScreenLayout } from "../../src/ui/components/ScreenBackground";

export default function AuthLayout() {
  const { color } = usePalette();
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: color.$bg },
        animation: "fade",
        animationDuration: 250,
      }}
      // PER-167: the shared canvas glow. Sign in, sign up, forgot and set
      // new password are always athlete cyan; subscription-selection and
      // success follow the mode (violet for a signed-in coach).
      screenLayout={authScreenLayout}
    >
      <Stack.Screen name="sign-in" />
      <Stack.Screen name="sign-up" />
      <Stack.Screen name="forgot-password" />
      {/*
        set-new-password completes a recovery link: AuthGate diverts a
        recovery-flagged session here (app/_layout.tsx §inSetNewPasswordScreen)
        instead of the tabs. Declared explicitly so its stack animation + back
        behaviour match the rest of the auth flow.
      */}
      <Stack.Screen name="set-new-password" />
      {/*
        subscription-selection + success live under (auth) because they're
        also rendered in the post-sign-up flow before the user reaches the
        app. They're additionally reached cross-segment from the profile
        drawer (ProfileDrawerContainer.onOpenSubscription) for an existing
        signed-in user managing their plan — AuthGate (app/_layout.tsx
        §inPostAuthSubscriptionFlow) whitelists both so a signed-in user
        isn't bounced back to the tabs. Declared explicitly so the stack
        animation + back behaviour match the rest of the auth flow rather
        than relying on file-based routing fallback.
      */}
      <Stack.Screen name="subscription-selection" />
      <Stack.Screen name="success" />
    </Stack>
  );
}
