import { ScreenShell } from "@/ui/components/ScreenShell";
import React from "react";
import { ScrollView, Switch, Text, TouchableOpacity, View } from "react-native";
import { PLogoDrawLoader } from "@/ui/components/PLogoDrawLoader";
import { IconChevronR, iconDefaults } from "@/ui/components/icons";
import { themedStyles, usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";

// [08-profile-settings shell refresh 2026]
// Header chrome moved to <HeaderBar> + <IconBtn> foundation primitives and
// the top safe-area inset is applied to a plain container (replacing the
// SafeAreaView top edge). Body list/scroll content kept on its StyleSheet
// per the cosmetic-refresh scope. Behaviour, props + testIDs unchanged.
// [01-design-system adoption sweep 2026-05-29]
// Foundation primitive shells swapped in: <Icon*> (Ionicons -> Lucide).
// checkmark-circle -> IconCheck (circle nuance dropped; same glyph intent).

/**
 * Privacy Settings — pure presenter. Visibility picker ported from
 * `persistence-mobile/app/privacy-settings.tsx`.
 *
 * v1 launch: the "Profile Visibility" section is NOT rendered — the only
 * choice it offered was public discoverability, which ships no discovery UI
 * or moderation yet (Apple Guideline 1.2 de-risk). With "public" gone the
 * lone "Private" option is not a real choice, so the whole section is hidden
 * rather than left as a single always-selected row. The container wiring
 * (`isProfilePublic` / `onUpdateVisibility`) is intentionally kept so it can
 * be reintroduced WITH moderation later without re-threading props.
 *
 * PORT-GAP (retained note): legacy stored `profile_visibility` ∈
 * {private, friends, public}. V2's `ApiProfile.isProfilePublic` is a boolean
 * — see `packages/mobile/src/domain/ports/api.port.ts:373`.
 */

export type PrivacyVisibility = "private" | "public";

export type PrivacySettingsPresenterProps = {
  isLoading: boolean;
  /**
   * Retained but unrendered for v1 (see the module header) — the Profile
   * Visibility section is hidden, so these are passed by the container but
   * not consumed here until a moderated re-launch.
   */
  isProfilePublic: boolean;
  onUpdateVisibility: (next: PrivacyVisibility) => void;
  onBack: () => void;
  onOpenPrivacyPolicy: () => void;
  onOpenTerms: () => void;
  onDeleteAccount: () => void;
  /** PER-266: "Email updates". */
  emailUpdatesOn: boolean;
  /** False until the app knows which way the switch is set. */
  emailUpdatesReady: boolean;
  emailUpdatesFailed: boolean;
  onSetEmailUpdates: (on: boolean) => void;
  metaAttributionAvailable: boolean;
  metaAttributionEnabled: boolean;
  onSetMetaAttributionEnabled: (enabled: boolean) => void;
  showTemplateWorkouts: boolean;
  onSetShowTemplateWorkouts: (enabled: boolean) => void;
};

export function PrivacySettingsPresenter({
  isLoading,
  // `isProfilePublic` / `onUpdateVisibility` are intentionally not
  // destructured for v1 — the Profile Visibility section is hidden. See the
  // module header.
  onBack,
  onOpenPrivacyPolicy,
  onOpenTerms,
  onDeleteAccount,
  emailUpdatesOn,
  emailUpdatesReady,
  emailUpdatesFailed,
  onSetEmailUpdates,
  metaAttributionAvailable,
  metaAttributionEnabled,
  onSetMetaAttributionEnabled,
  showTemplateWorkouts,
  onSetShowTemplateWorkouts,
}: PrivacySettingsPresenterProps) {
  const t = useT();
  const styles = useStyles();
  const { color } = usePalette();
  if (isLoading) {
    return (
      <ScreenShell
        template="pushed"
        title={t("account:privacy.title")}
        onBack={onBack}
        backLabel={t("account:goBack")}
        backTestID="privacy-settings-back"
      >
        <View style={styles.loadingContainer} testID="privacy-settings-loader">
          <PLogoDrawLoader />
        </View>
      </ScreenShell>
    );
  }

  return (
    <ScreenShell
      template="pushed"
      title={t("account:privacy.title")}
      onBack={onBack}
      backLabel={t("account:goBack")}
      backTestID="privacy-settings-back"
    >
      <ScrollView style={styles.content} testID="privacy-settings-scroll">
        {/* Profile Visibility section HIDDEN for v1 launch — its only choice
            was public discoverability (no discovery UI / moderation yet;
            Apple Guideline 1.2 de-risk), leaving no real Private-vs-Public
            choice. Container wiring retained; see the module header. */}

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("account:privacy.library")}
          </Text>
          <View style={styles.option} testID="settings-show-template-workouts">
            <View style={styles.optionContent}>
              <Text style={styles.optionTitle}>
                {t("account:privacy.templates")}
              </Text>
              <Text style={styles.optionDescription}>
                {t("account:privacy.templatesBody")}
              </Text>
            </View>
            <Switch
              value={showTemplateWorkouts}
              onValueChange={onSetShowTemplateWorkouts}
              accessibilityLabel={t("account:privacy.templates")}
            />
          </View>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("account:privacy.data")}
          </Text>
          <Text style={styles.sectionDescription}>
            {t("account:privacy.dataBody")}
          </Text>
          <View style={styles.option} testID="privacy-settings-email-updates">
            <View style={styles.optionContent}>
              <Text style={styles.optionTitle}>
                {t("account:emailUpdates.title")}
              </Text>
              <Text style={styles.optionDescription}>
                {t("account:emailUpdates.body")}
              </Text>
              {emailUpdatesFailed ? (
                <Text style={styles.optionError} accessibilityRole="alert">
                  {t("account:emailUpdates.saveFailed")}
                </Text>
              ) : null}
            </View>
            <Switch
              value={emailUpdatesOn}
              onValueChange={onSetEmailUpdates}
              disabled={!emailUpdatesReady}
              accessibilityLabel={t("account:emailUpdates.title")}
              accessibilityHint={t("account:emailUpdates.body")}
              testID="privacy-settings-email-switch"
            />
          </View>
          {metaAttributionAvailable ? (
            <View
              style={styles.option}
              testID="privacy-settings-meta-attribution"
            >
              <View style={styles.optionContent}>
                <Text style={styles.optionTitle}>
                  {t("account:privacy.ads")}
                </Text>
                <Text style={styles.optionDescription}>
                  {t("account:privacy.adsBody")}
                </Text>
              </View>
              <Switch
                value={metaAttributionEnabled}
                onValueChange={onSetMetaAttributionEnabled}
                accessibilityLabel={t("account:privacy.adsAllow")}
              />
            </View>
          ) : null}
        </View>

        {/* Legal — the Privacy Policy + Terms live here now that the drawer's
            row points at this settings screen rather than straight at the
            policy. Keeps the (App Store–required) policy reachable. */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("account:privacy.legal")}
          </Text>
          <TouchableOpacity
            style={styles.option}
            onPress={onOpenPrivacyPolicy}
            testID="privacy-settings-policy"
            accessibilityRole="button"
          >
            <View style={styles.optionContent}>
              <Text style={styles.optionTitle}>
                {t("account:privacy.policy")}
              </Text>
            </View>
            <IconChevronR {...iconDefaults({ size: 16 })} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.option}
            onPress={onOpenTerms}
            testID="privacy-settings-terms"
            accessibilityRole="button"
          >
            <View style={styles.optionContent}>
              <Text style={styles.optionTitle}>
                {t("account:privacy.terms")}
              </Text>
            </View>
            <IconChevronR {...iconDefaults({ size: 16 })} />
          </TouchableOpacity>
        </View>

        {/* Account deletion — App Store Guideline 5.1.1(v). Destructive,
            irreversible; the container gates it behind a double-confirm. */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">
            {t("account:delete.confirm")}
          </Text>
          <Text style={styles.sectionDescription}>
            {t("account:delete.what")}
          </Text>
          <TouchableOpacity
            style={[styles.option, styles.dangerOption]}
            onPress={onDeleteAccount}
            testID="privacy-settings-delete-account"
            accessibilityRole="button"
            accessibilityLabel={t("account:menu.deleteAccount")}
          >
            <View style={styles.optionContent}>
              <Text style={[styles.optionTitle, styles.dangerTitle]}>
                {t("account:delete.confirm")}
              </Text>
            </View>
            <IconChevronR
              {...iconDefaults({ size: 16 })}
              color={color.$errorText}
            />
          </TouchableOpacity>
        </View>
      </ScrollView>
    </ScreenShell>
  );
}

const useStyles = themedStyles(({ color, shadowOpacity }) => ({
  content: {
    flex: 1,
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  section: {
    marginBottom: 32,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "600" as const,
    lineHeight: 28,
    color: color.$text,
    marginBottom: 8,
  },
  sectionDescription: {
    fontSize: 14,
    fontWeight: "400" as const,
    lineHeight: 20,
    marginBottom: 16,
    color: color.$text2,
  },
  option: {
    backgroundColor: color.$surface,
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    shadowColor: color.$shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: shadowOpacity(0.1),
    shadowRadius: 4,
    elevation: 2,
  },
  dangerOption: {
    borderWidth: 1,
    borderColor: color.$errorLine,
  },
  dangerTitle: {
    color: color.$errorText,
  },
  optionContent: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: "600" as const,
    lineHeight: 24,
    color: color.$text,
    marginBottom: 4,
  },
  optionDescription: {
    color: color.$text2,
    fontSize: 13,
    lineHeight: 18,
    paddingRight: 12,
  },
  optionError: {
    color: color.$errorText,
    fontSize: 13,
    lineHeight: 18,
    paddingTop: 6,
    paddingRight: 12,
  },
}));
