import { Pressable, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAvoider } from "@/ui/components/foundation/KeyboardAvoider";
import { View } from "@tamagui/core";
import Animated, { FadeIn } from "react-native-reanimated";
import { Text, Input, Button, Column, Row } from "@/ui/components";
import { useStaggeredEntry } from "@/ui/hooks/useStaggeredEntry";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

type ForgotPasswordPresenterProps = {
  email: string;
  onEmailChange: (text: string) => void;
  onSubmit: () => void;
  onBackToSignIn: () => void;
  isLoading: boolean;
  error: string | null;
  isSuccess: boolean;
};

export function ForgotPasswordPresenter({
  email,
  onEmailChange,
  onSubmit,
  onBackToSignIn,
  isLoading,
  error,
  isSuccess,
}: ForgotPasswordPresenterProps) {
  const t = useT();
  const { edge, pick } = usePalette();
  const insets = useSafeAreaInsets();
  const headerStyle = useStaggeredEntry(0);
  const formStyle = useStaggeredEntry(1);
  const ctaStyle = useStaggeredEntry(2);
  const footerStyle = useStaggeredEntry(3);

  return (
    <View
      flex={1}
      // Keep the centred form clear of the status bar / Dynamic Island and
      // the home indicator when it fills the screen (safe-area audit, Brad
      // 15 Dec).
      paddingTop={insets.top}
      paddingBottom={insets.bottom}
      testID="forgot-password-screen"
    >
      <KeyboardAvoider style={styles.flex}>
        <View flex={1} justifyContent="center" paddingHorizontal="$xl">
          {/* Header */}
          <Animated.View style={headerStyle}>
            <View alignItems="center" marginBottom={40}>
              <Text variant="h2" align="center" testID="screen-title">
                {t("account:auth.reset")}
              </Text>
              <Text variant="bodySmall" muted align="center" marginTop="$sm">
                {isSuccess
                  ? t("account:auth.resetCheck")
                  : t("account:auth.resetIntro")}
              </Text>
            </View>
          </Animated.View>

          {isSuccess ? (
            /* Success state */
            <Animated.View entering={FadeIn.duration(300)}>
              <Column gap="lg" alignItems="center">
                <View
                  width={64}
                  height={64}
                  borderRadius="$full"
                  backgroundColor={pick(
                    "rgba(34, 197, 94, 0.1)",
                    "$successDim",
                  )}
                  alignItems="center"
                  justifyContent="center"
                  borderWidth={1}
                  borderColor={pick(
                    "rgba(34, 197, 94, 0.2)",
                    edge("success", 0.2),
                  )}
                >
                  <Text variant="h2" color="$successText" testID="success-icon">
                    ✓
                  </Text>
                </View>
                <Text
                  variant="body"
                  muted
                  align="center"
                  testID="success-message"
                >
                  {t("account:auth.resetSent")}
                </Text>
                <View width="100%" marginTop="$base">
                  <Button
                    label={t("account:auth.backToSignIn")}
                    onPress={onBackToSignIn}
                    variant="outline"
                    fullWidth
                    size="lg"
                    testID="back-to-sign-in"
                  />
                </View>
              </Column>
            </Animated.View>
          ) : (
            /* Form state */
            <>
              {/* Error */}
              {error && (
                <Animated.View entering={FadeIn.duration(200)}>
                  <View
                    backgroundColor={pick(
                      "rgba(239, 68, 68, 0.1)",
                      "$errorDim",
                    )}
                    borderRadius="$md"
                    paddingHorizontal="$base"
                    paddingVertical="$md"
                    marginBottom="$base"
                    borderWidth={1}
                    borderColor={pick(
                      "rgba(239, 68, 68, 0.2)",
                      edge("error", 0.2),
                    )}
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
                <Input
                  label={t("account:auth.email")}
                  placeholder={t("account:auth.emailExample")}
                  value={email}
                  onChangeText={onEmailChange}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoComplete="email"
                  testID="email"
                />
              </Animated.View>

              <View height={28} />

              <Animated.View style={ctaStyle}>
                <Button
                  label={
                    isLoading
                      ? t("account:auth.sending")
                      : t("account:auth.sendReset")
                  }
                  onPress={onSubmit}
                  isLoading={isLoading}
                  isDisabled={isLoading}
                  fullWidth
                  size="lg"
                  testID="submit"
                />
              </Animated.View>

              {/* Back to sign in */}
              <Animated.View style={footerStyle}>
                <View alignItems="center" marginTop={36}>
                  <Pressable
                    onPress={onBackToSignIn}
                    testID="back-to-sign-in-link"
                    hitSlop={8}
                  >
                    <Row gap="xs">
                      <Text
                        variant="bodySmall"
                        color="$primaryText"
                        fontWeight="500"
                      >
                        {t("account:auth.backArrow")}
                      </Text>
                    </Row>
                  </Pressable>
                </View>
              </Animated.View>
            </>
          )}
        </View>
      </KeyboardAvoider>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
