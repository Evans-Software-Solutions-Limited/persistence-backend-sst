import {
  Platform,
  Pressable,
  StyleSheet,
  Text as RNText,
  View as RNView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardAwareScroll } from "@/ui/components/foundation/KeyboardAwareScroll";
import { View, Text as TamaguiText } from "@tamagui/core";
import Animated, { FadeIn } from "react-native-reanimated";
import type { OAuthProvider } from "@/domain/ports/auth.port";
import {
  Text,
  Input,
  Button,
  Column,
  Row,
  OAuthButton,
  AppleSignInButton,
} from "@/ui/components";
import { IconCheck } from "@/ui/components/icons";
import { useBrandTitleStyle } from "@/ui/hooks/useBrandTitleStyle";
import { useStaggeredEntry } from "@/ui/hooks/useStaggeredEntry";
import { useT } from "@/ui/hooks/useT";
import { usePalette } from "@/ui/theme/ColourMode";

type SignUpPresenterProps = {
  email: string;
  password: string;
  confirmPassword: string;
  /** PER-266: the optional "Email me…" box. */
  emailUpdates: boolean;
  onEmailUpdatesChange: (ticked: boolean) => void;
  onEmailChange: (text: string) => void;
  onPasswordChange: (text: string) => void;
  onConfirmPasswordChange: (text: string) => void;
  onSubmit: () => void;
  onOAuth: (provider: OAuthProvider) => void;
  onSignIn: () => void;
  isLoading: boolean;
  oauthLoading: OAuthProvider | null;
  error: string | null;
  confirmationSent: boolean;
  /**
   * Supabase silently did nothing because the address already has an account, so
   * no confirmation email is coming. A HINT ONLY (see useAuth().signUp) — it
   * swaps this screen's copy for "sign in instead" guidance and never gates the
   * flow, so being wrong is cosmetic.
   */
  mayAlreadyExist?: boolean;
};

export function SignUpPresenter({
  email,
  password,
  confirmPassword,
  emailUpdates,
  onEmailUpdatesChange,
  onEmailChange,
  onPasswordChange,
  onConfirmPasswordChange,
  onSubmit,
  onOAuth,
  onSignIn,
  isLoading,
  oauthLoading,
  error,
  confirmationSent,
  mayAlreadyExist = false,
}: SignUpPresenterProps) {
  const t = useT();
  const { color, edge, pick, wash } = usePalette();
  const insets = useSafeAreaInsets();
  const isAnyLoading = isLoading || oauthLoading !== null;

  const brandTitle = useBrandTitleStyle();

  const brandStyle = useStaggeredEntry(0);
  const oauthStyle = useStaggeredEntry(1);
  const dividerStyle = useStaggeredEntry(2);
  const formStyle = useStaggeredEntry(3);
  const ctaStyle = useStaggeredEntry(4);
  const footerStyle = useStaggeredEntry(5);

  return (
    <View
      flex={1}
      // Keep the centred form clear of the status bar / Dynamic Island and
      // the home indicator when it fills the screen (safe-area audit, Brad
      // 15 Dec).
      paddingTop={insets.top}
      paddingBottom={insets.bottom}
      testID="sign-up-screen"
    >
      <KeyboardAwareScroll
        style={styles.flex}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View flex={1} justifyContent="center" paddingHorizontal="$xl">
          {/* Brand mark */}
          <Animated.View style={brandStyle}>
            <View alignItems="center" marginBottom={40}>
              <TamaguiText
                fontFamily="$heading"
                fontSize={brandTitle.fontSize}
                fontWeight="700"
                color="$color"
                letterSpacing={brandTitle.letterSpacing}
                numberOfLines={1}
                testID="brand-title"
              >
                {t("account:auth.brand")}
              </TamaguiText>
              <Text
                variant="h3"
                align="center"
                marginTop="$lg"
                testID="screen-title"
              >
                {t("account:auth.createAccount")}
              </Text>
              <Text variant="bodySmall" muted align="center" marginTop="$xs">
                {t("account:auth.startTracking")}
              </Text>
            </View>
          </Animated.View>

          {confirmationSent ? (
            /* Email confirmation success state */
            <Animated.View entering={FadeIn.duration(300)}>
              <Column gap="lg" alignItems="center">
                <View
                  width={64}
                  height={64}
                  borderRadius="$full"
                  backgroundColor={
                    mayAlreadyExist
                      ? pick("rgba(250, 204, 21, 0.1)", wash("warning", 0.1))
                      : pick("rgba(34, 197, 94, 0.1)", "$successDim")
                  }
                  alignItems="center"
                  justifyContent="center"
                  borderWidth={1}
                  borderColor={
                    mayAlreadyExist
                      ? pick("rgba(250, 204, 21, 0.2)", edge("warning", 0.2))
                      : pick("rgba(34, 197, 94, 0.2)", edge("success", 0.2))
                  }
                >
                  <Text
                    variant="h2"
                    color={mayAlreadyExist ? "$warningText" : "$successText"}
                    testID="success-icon"
                  >
                    {mayAlreadyExist ? "!" : "✓"}
                  </Text>
                </View>
                <Text
                  variant="body"
                  muted
                  align="center"
                  testID="confirmation-message"
                >
                  {mayAlreadyExist
                    ? // Hedged deliberately. The signal behind this branch is a
                      // HINT (an empty `identities` array — see the adapter) and
                      // was never verified against a live project, so the copy
                      // must not assert as FACT that no email was sent. If the
                      // hint misfires, a genuine new registrant told to stop
                      // looking for their confirmation email is a worse dead end
                      // than the bug this fixes. Both readings stay true here.
                      t("account:auth.mayExist")
                    : t("account:auth.checkEmail")}
                </Text>
                <View width="100%" marginTop="$base">
                  <Button
                    label={t("account:auth.backToSignIn")}
                    onPress={onSignIn}
                    variant="outline"
                    fullWidth
                    size="lg"
                    testID="back-to-sign-in"
                  />
                </View>
              </Column>
            </Animated.View>
          ) : (
            <>
              {/* OAuth */}
              <Animated.View style={oauthStyle}>
                <Column gap="base">
                  <OAuthButton
                    label={t("account:auth.google")}
                    onPress={() => onOAuth("google")}
                    isLoading={oauthLoading === "google"}
                    isDisabled={isAnyLoading}
                    icon="G"
                    testID="google-oauth"
                  />
                  {Platform.OS === "ios" && (
                    <AppleSignInButton
                      onPress={() => onOAuth("apple")}
                      isLoading={oauthLoading === "apple"}
                      isDisabled={isAnyLoading}
                      testID="apple-oauth"
                    />
                  )}
                </Column>
              </Animated.View>

              {/* Divider */}
              <Animated.View style={dividerStyle}>
                <Row gap="base" marginVertical={28}>
                  <View
                    flex={1}
                    height={1}
                    backgroundColor="$borderColor"
                    opacity={pick(0.3, 0.85)}
                  />
                  <TamaguiText
                    fontFamily="$body"
                    fontSize={11}
                    color="$colorMuted"
                    textTransform="uppercase"
                    letterSpacing={3}
                    fontWeight="500"
                  >
                    {t("account:auth.or")}
                  </TamaguiText>
                  <View
                    flex={1}
                    height={1}
                    backgroundColor="$borderColor"
                    opacity={pick(0.3, 0.85)}
                  />
                </Row>
              </Animated.View>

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

              {/* Form */}
              <Animated.View style={formStyle}>
                <Column gap="base">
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
                  <Input
                    label={t("account:auth.password")}
                    placeholder={t("account:auth.createPassword")}
                    value={password}
                    onChangeText={onPasswordChange}
                    secureTextEntry
                    showPasswordToggle
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
                    testID="password"
                  />
                  <Input
                    label={t("account:auth.confirmPasswordTitle")}
                    placeholder={t("account:auth.confirmYourPassword")}
                    value={confirmPassword}
                    onChangeText={onConfirmPasswordChange}
                    secureTextEntry
                    showPasswordToggle
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="new-password"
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
                  <Pressable
                    style={styles.optIn}
                    onPress={() => onEmailUpdatesChange(!emailUpdates)}
                    disabled={isAnyLoading}
                    accessibilityRole="checkbox"
                    accessibilityState={{
                      checked: emailUpdates,
                      disabled: isAnyLoading,
                    }}
                    accessibilityLabel={t("account:emailUpdates.signUpBox")}
                    testID="email-updates-box"
                  >
                    <RNView
                      style={[
                        styles.box,
                        {
                          borderColor: emailUpdates
                            ? pick(color.$primary, color.$primaryLine)
                            : color.$controlLine,
                          backgroundColor: emailUpdates
                            ? color.$primary
                            : "transparent",
                        },
                      ]}
                    >
                      {emailUpdates ? (
                        <IconCheck
                          size={16}
                          strokeWidth={3.5}
                          color={color.$ink}
                        />
                      ) : null}
                    </RNView>
                    <RNText style={[styles.optInText, { color: color.$text2 }]}>
                      {t("account:emailUpdates.signUpBox")}
                    </RNText>
                  </Pressable>
                </Column>
              </Animated.View>

              <View height={28} />

              <Animated.View style={ctaStyle}>
                <Button
                  label={
                    isLoading
                      ? t("account:auth.creatingAccount")
                      : t("account:auth.createAccount")
                  }
                  onPress={onSubmit}
                  isLoading={isLoading}
                  isDisabled={isAnyLoading}
                  fullWidth
                  size="lg"
                  testID="sign-up"
                />
              </Animated.View>

              {/* Sign in link */}
              <Animated.View style={footerStyle}>
                <View alignItems="center" marginTop={36}>
                  <Pressable
                    onPress={onSignIn}
                    testID="sign-in-link"
                    hitSlop={8}
                  >
                    <Row gap="xs">
                      <Text variant="bodySmall" muted>
                        {t("account:auth.haveAccount")}
                      </Text>
                      <Text
                        variant="bodySmall"
                        color="$primaryText"
                        fontWeight="600"
                      >
                        {t("account:auth.signIn")}
                      </Text>
                    </Row>
                  </Pressable>
                </View>
              </Animated.View>
            </>
          )}
        </View>
      </KeyboardAwareScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  optIn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 44,
  },
  box: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
  },
  optInText: {
    flex: 1,
    fontFamily: "Geist",
    fontSize: 14,
    lineHeight: 20,
  },
});
