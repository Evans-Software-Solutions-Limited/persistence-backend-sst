import { StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { View } from "@tamagui/core";
import Animated, { FadeIn } from "react-native-reanimated";
import { Text, Input, Button, Column } from "@/ui/components";
import { useStaggeredEntry } from "@/ui/hooks/useStaggeredEntry";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

type SetNewPasswordPresenterProps = {
  password: string;
  confirmPassword: string;
  onPasswordChange: (text: string) => void;
  onConfirmPasswordChange: (text: string) => void;
  onSubmit: () => void;
  isLoading: boolean;
  error: string | null;
  isSuccess: boolean;
};

/**
 * Set-new-password screen — shown after a recovery link establishes a session
 * (see [[password-recovery]]). Mirrors the ForgotPassword auth-screen design
 * (glow backdrop, staggered entry, shared Input/Button) since the legacy app
 * had no equivalent screen to port.
 */
export function SetNewPasswordPresenter({
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
  isLoading,
  error,
  isSuccess,
}: SetNewPasswordPresenterProps) {
  const t = useT();
  const { edge, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const headerStyle = useStaggeredEntry(0);
  const formStyle = useStaggeredEntry(1);
  const ctaStyle = useStaggeredEntry(2);

  return (
    <View
      flex={1}
      // Keep the centred form clear of the status bar / Dynamic Island and
      // the home indicator when it fills the screen (safe-area audit, Brad
      // 15 Dec).
      paddingTop={insets.top}
      paddingBottom={insets.bottom}
      testID="set-new-password-screen"
    >
      <KeyboardAvoider style={styles.flex}>
        <View flex={1} justifyContent="center" paddingHorizontal="$xl">
          {/* Header */}
          <Animated.View style={headerStyle}>
            <View alignItems="center" marginBottom={40}>
              <Text variant="h2" align="center" testID="screen-title">
                {t("account:auth.setNew")}
              </Text>
              <Text variant="bodySmall" muted align="center" marginTop="$sm">
                {isSuccess
                  ? t("account:auth.updated")
                  : t("account:auth.chooseNew")}
              </Text>
            </View>
          </Animated.View>

          {/* Error */}
          {error && (
            <Animated.View entering={FadeIn.duration(200)}>
              <View
                backgroundColor={pick("rgba(239, 68, 68, 0.1)", "$errorDim")}
                borderRadius="$md"
                paddingHorizontal="$base"
                paddingVertical="$md"
                marginBottom="$base"
                borderWidth={1}
                borderColor={pick("rgba(239, 68, 68, 0.2)", edge("error", 0.2))}
              >
                <Text
                  variant="bodySmall"
                  color="$errorText"
                  align="center"
                  testID="error-message"
                >
                  {error}
                </Text>
              </View>
            </Animated.View>
          )}

          <Animated.View style={formStyle}>
            <Column gap="base">
              <Input
                label={t("account:auth.newPassword")}
                placeholder={t("account:auth.enterNew")}
                value={password}
                onChangeText={onPasswordChange}
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                testID="password"
              />
              <Input
                label={t("account:auth.confirmPassword")}
                placeholder={t("account:auth.reenterNew")}
                value={confirmPassword}
                onChangeText={onConfirmPasswordChange}
                secureTextEntry
                showPasswordToggle
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="password-new"
                error={
                  confirmPassword.length > 0 && password !== confirmPassword
                    ? t("account:auth.passwordsDiffer")
                    : undefined
                }
                helperText={
                  confirmPassword.length > 0 && password === confirmPassword
                    ? t("account:auth.passwordsMatch")
                    : undefined
                }
                testID="confirm-password"
              />
            </Column>
          </Animated.View>

          <View height={28} />

          <Animated.View style={ctaStyle}>
            <Button
              label={
                isLoading
                  ? t("account:auth.saving")
                  : t("account:auth.savePassword")
              }
              onPress={onSubmit}
              isLoading={isLoading}
              isDisabled={isLoading}
              fullWidth
              size="lg"
              testID="submit"
            />
          </Animated.View>
        </View>
      </KeyboardAvoider>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
