import type { SupportedLocale } from "@/domain/models/mealprint";
import { Text, View } from "@tamagui/core";
import { useState } from "react";
import { Platform, Pressable } from "react-native";

import { Avatar, Pill, SideMenu } from "@/ui/components/foundation";
import type { PillTone } from "@/ui/components/foundation/tones";
import { DrawerRow } from "@/ui/components/composite";
import { planName } from "@/ui/components/subscription/planText";
import { DrawerSection } from "@/ui/components/profile/DrawerSection";
import {
  IconAppearance,
  IconBell,
  IconHealth,
  IconBasket,
  IconCrown,
  IconLanguage,
  IconLogout,
  IconSettings,
  IconTrash,
  IconUser,
  iconDefaults,
} from "@/ui/components/icons";
import { type SubscriptionTierName } from "@/domain/models/subscription";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import { ModeSwitchCardPresenter } from "./ModeSwitchCardPresenter";
import { SignOutConfirmDialog } from "./SignOutConfirmDialog";
import { currentLanguage } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";
import type { ThemePreference } from "@/ui/theme";
import { usePalette } from "@/ui/theme/ColourMode";
import { APPEARANCE_NAMES } from "./AppearancePresenter";

/**
 * <ProfileDrawerPresenter> — the ProfileDrawer body (identity + mode-switch +
 * one list of rows).
 *
 * Spec: specs/08-profile-settings/design.md § <ProfileDrawerPresenter>
 *       + § Revised 2026-05-31 (real hooks / routes / tall height)
 *       specs/08-profile-settings/requirements.md STORY-001/002/004/005/006/007
 * Source: extra.jsx:7–108.
 *
 * PER-242 (canvas FA9 / FC8, then Brad's phone tests): it opens from the left
 * as a <SideMenu>, one list straight on the panel with hairlines between rows.
 *
 * Pure presenter — the container (ProfileDrawerContainer) owns all data +
 * navigation + the sign-out mutation. The mode-switch card renders when
 * `isTrainerEligible` (STORY-003 AC 3.1) — and ALWAYS in coach mode, so the
 * way back to athlete never depends on the subscription request (PER-77).
 */

// Maps the live SubscriptionTierName union to the drawer's badge label.
// Returns null for free tier — caller skips rendering the badge.
export function tierBadge(tier: SubscriptionTierName): string | null {
  switch (tier) {
    case "free":
      return null;
    case "premium":
      return "PREMIUM";
    case "premium_plus":
      return "PREMIUM+";
    case "individual_trainer":
    case "start_up_coach_plus":
    case "coach":
    case "coach_pro":
      return "COACH";
  }
}

// Pill tone for the same: premium is gold, the rest are neutral (PER-242).
export function tierPillTone(tier: SubscriptionTierName): PillTone {
  switch (tier) {
    case "premium":
    case "premium_plus":
      return "gold";
    case "free":
    case "individual_trainer":
    case "start_up_coach_plus":
    case "coach":
    case "coach_pro":
      return "neutral";
  }
}

export type ProfileDrawerProfile = {
  name: string;
  email: string;
  initials: string;
  age: number | null;
  weightKg?: number;
  /** Display-unit preference for `weightKg`. Defaults to "kg" when absent. */
  weightUnit?: WeightUnit;
};

export type ProfileDrawerSubscription = {
  tier: SubscriptionTierName;
  inTrial: boolean;
};

export type ProfileDrawerPresenterProps = {
  visible: boolean;
  onClose: () => void;
  profile?: ProfileDrawerProfile;
  subscription?: ProfileDrawerSubscription;
  healthConnected?: boolean;
  mode: "athlete" | "coach";
  isTrainerEligible: boolean;
  /** Undefined until 10-trainer-features ships useTrainerClients. */
  clientCount?: number;
  isSigningOut?: boolean;
  /**
   * True when the profile fetch has failed with no cached payload to fall back
   * on (QA-9). Swaps the infinite "Loading…" for an actionable error + retry.
   */
  profileErrored?: boolean;
  /** Manual retry for the errored empty state. */
  onRetryProfile?: () => void;
  onSwitchMode: (next: "athlete" | "coach") => void | Promise<void>;
  onOpenProfile: () => void;
  onOpenHealth: () => void;
  onOpenSubscription: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  /** Left out while there is only one language to choose (PER-246). */
  onOpenLanguage?: () => void;
  appearance: ThemePreference;
  /** Left out where Appearance can't be chosen yet (PER-261). */
  onOpenAppearance?: () => void;
  foodMarket?: SupportedLocale;
  /** Left out while the UK is the only food market to choose (PER-246). */
  onOpenFoodMarket?: () => void;
  onDeleteAccount: () => void;
  onSignOut: () => void | Promise<void>;
};

// Join non-empty fragments with " · " — keeps "undefined · undefinedkg" out
// of the sub label when optional profile fields aren't filled in yet.
function profileDetailsSub(p: ProfileDrawerProfile): string {
  return [
    p.name,
    p.age != null ? String(p.age) : null,
    // Preserve the exact legacy "<n>kg" format (no space, no forced decimal)
    // for metric; `weightInUnit` converts + rounds the imperial branch.
    p.weightKg != null
      ? `${weightInUnit(p.weightKg, p.weightUnit ?? "kg")}${p.weightUnit ?? "kg"}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Account-deletion entry point — App Store Guideline 5.1.1(v). Factored out
 * because it renders in BOTH drawer states: the normal body AND the
 * profile-didn't-load body. The guideline requires a route to deletion, and a
 * failed profile fetch must not be able to take that route away — before this,
 * `!profile` early-returned past every menu row, so a stuck fetch left the user
 * (and App Review) with no way to delete their account at all.
 */
function DeleteAccountRow({ onPress }: { onPress: () => void }) {
  const t = useT();
  return (
    <DrawerRow
      icon={<IconTrash {...iconDefaults({ size: 16 })} />}
      tone="error"
      title={t("account:menu.deleteAccount")}
      sub={t("account:menu.deleteAccountSub")}
      onPress={onPress}
      testID="row-delete-account"
    />
  );
}

export function ProfileDrawerPresenter({
  visible,
  onClose,
  profile,
  subscription,
  healthConnected,
  mode,
  isTrainerEligible,
  clientCount,
  isSigningOut = false,
  profileErrored = false,
  onRetryProfile,
  onSwitchMode,
  onOpenProfile,
  onOpenHealth,
  onOpenSubscription,
  onOpenNotifications,
  onOpenSettings,
  onOpenLanguage,
  appearance,
  onOpenAppearance,
  foodMarket,
  onOpenFoodMarket,
  onDeleteAccount,
  onSignOut,
}: ProfileDrawerPresenterProps) {
  const t = useT();
  const { color } = usePalette();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const isCoach = mode === "coach";
  const tone = isCoach ? "trainer" : "primary";

  // First-paint / cache-loading state — profile hasn't resolved yet. When the
  // fetch has failed outright with nothing cached (QA-9), surface an actionable
  // error + retry instead of an infinite "Loading…" (the drawer has no
  // pull-to-refresh, so a permanent loader was a dead end after logout→login).
  if (!profile) {
    return (
      <SideMenu visible={visible} onClose={onClose} testID="profile-menu">
        <View
          flexDirection="row"
          alignItems="center"
          gap={14}
          marginBottom={16}
        >
          <Avatar initials="–" size={56} tone="primary" />
          <View flex={1}>
            <Text
              fontFamily="$display"
              fontWeight="700"
              fontSize={24}
              color="$text3"
            >
              {profileErrored
                ? t("account:menu.loadFailed")
                : t("loadingEllipsis")}
            </Text>
          </View>
        </View>
        {profileErrored ? (
          <View gap={12} testID="profile-drawer-error">
            <Text fontFamily="$body" fontSize={13} color="$text2">
              {t("account:menu.loadFailedBody")}
            </Text>
            {onRetryProfile ? (
              <Pressable
                onPress={onRetryProfile}
                accessibilityRole="button"
                accessibilityLabel={t("account:menu.retry")}
                testID="profile-drawer-retry"
                style={({ pressed }) => ({
                  paddingVertical: 14,
                  borderWidth: 1,
                  borderColor: color.$border3,
                  borderRadius: 12,
                  opacity: pressed ? 0.8 : 1,
                  alignItems: "center",
                  justifyContent: "center",
                })}
              >
                <Text
                  fontFamily="$display"
                  fontWeight="600"
                  fontSize={13}
                  color="$text"
                >
                  {t("tryAgain")}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        <DrawerSection>
          <DeleteAccountRow onPress={onDeleteAccount} />
        </DrawerSection>
      </SideMenu>
    );
  }

  return (
    <SideMenu visible={visible} onClose={onClose} testID="profile-menu">
      {/* Identity block — extra.jsx:30–41 */}
      <View flexDirection="row" alignItems="center" gap={14} marginBottom={16}>
        <Avatar
          initials={profile.initials}
          size={56}
          tone="primary"
          badge={isCoach ? t("coachMode") : undefined}
          badgeTone="neutral"
        />
        <View flex={1}>
          <Text
            fontFamily="$display"
            fontWeight="700"
            fontSize={24}
            letterSpacing={-0.5}
            color="$text"
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {profile.name}
          </Text>
          <Text
            fontFamily="$body"
            fontSize={12}
            color="$text3"
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {profile.email}
          </Text>
          <View flexDirection="row" gap={6} marginTop={6}>
            {subscription && tierBadge(subscription.tier) ? (
              <Pill
                tone={isCoach ? "neutral" : tierPillTone(subscription.tier)}
                size="xs"
              >
                {tierBadge(subscription.tier) as string}
              </Pill>
            ) : null}
            {subscription?.inTrial ? (
              // Numberless — the pill shows a user is IN a trial (real backend
              // `inTrial`), but we don't fabricate a day count: the real length
              // comes from Apple's offer, not a client constant.
              <Pill tone={isCoach ? "neutral" : "ember"} size="xs">
                {t("account:menu.freeTrial")}
              </Pill>
            ) : null}
          </View>
        </View>
      </View>

      {/* Mode-switch card — for trainer-eligible users (STORY-003 AC 3.1).
          In coach mode it always renders: `isTrainerEligible` stays false
          while the subscription request is loading, stalled or failed
          offline, and hiding the card then left no way back to athlete
          mode (PER-77). Switching TO athlete needs no entitlement; switching
          to coach stays gated (the card only offers coach from athlete
          mode, which still requires eligibility). */}
      {isTrainerEligible || mode === "coach" ? (
        <ModeSwitchCardPresenter
          mode={mode}
          clientCount={clientCount}
          onSwitch={onSwitchMode}
          testID="mode-switch-card"
        />
      ) : null}

      {/* One list, every row the same (Brad, after the 1.4.0 phone test). */}
      <DrawerSection>
        <DrawerRow
          icon={<IconUser {...iconDefaults({ size: 16 })} />}
          tone={tone}
          title={t("account:menu.editProfile")}
          sub={profileDetailsSub(profile)}
          onPress={onOpenProfile}
          testID="row-profile-details"
        />
        <DrawerRow
          icon={<IconHealth {...iconDefaults({ size: 16 })} />}
          tone={tone}
          title={
            healthConnected
              ? t("account:menu.health")
              : t("account:menu.connectHealth")
          }
          sub={
            healthConnected
              ? Platform.OS === "android"
                ? t("account:menu.healthConnectConnected")
                : t("account:menu.appleHealthConnected")
              : t("account:menu.notConnected")
          }
          trailing={
            healthConnected ? (
              <View
                width={6}
                height={6}
                borderRadius={3}
                backgroundColor="$successLine"
                testID="health-connected-dot"
              />
            ) : undefined
          }
          onPress={onOpenHealth}
          testID="row-health"
        />
        {subscription ? (
          <DrawerRow
            icon={<IconCrown {...iconDefaults({ size: 16 })} />}
            tone={tone}
            title={t("account:menu.manageSubscription")}
            // As the subscription page names it.
            sub={planName(subscription.tier)}
            onPress={onOpenSubscription}
            testID="row-subscription"
          />
        ) : null}
        <DrawerRow
          icon={<IconBell {...iconDefaults({ size: 16 })} />}
          tone={tone}
          title={t("notifications")}
          sub={t("account:menu.dailyReminder")}
          onPress={onOpenNotifications}
          testID="row-notifications"
        />
        {onOpenLanguage ? (
          <DrawerRow
            icon={<IconLanguage {...iconDefaults({ size: 16 })} />}
            tone={tone}
            title={t("language.title")}
            sub={t(`language.${currentLanguage()}`)}
            onPress={onOpenLanguage}
            testID="row-language"
          />
        ) : null}
        {onOpenAppearance ? (
          <DrawerRow
            icon={<IconAppearance {...iconDefaults({ size: 16 })} />}
            tone={tone}
            title={t("account:appearance.title")}
            sub={t(APPEARANCE_NAMES[appearance])}
            onPress={onOpenAppearance}
            testID="row-appearance"
          />
        ) : null}
        {onOpenFoodMarket ? (
          <DrawerRow
            icon={<IconBasket {...iconDefaults({ size: 16 })} />}
            tone={tone}
            title={t("account:foodMarket.title")}
            sub={t(
              foodMarket === "de-DE"
                ? "account:foodMarket.germany"
                : "account:foodMarket.uk",
            )}
            onPress={onOpenFoodMarket}
            testID="row-food-market"
          />
        ) : null}
        <DrawerRow
          icon={<IconSettings {...iconDefaults({ size: 16 })} />}
          tone={tone}
          title={t("account:menu.privacy")}
          sub={t("account:menu.privacySub")}
          onPress={onOpenSettings}
          testID="row-settings"
        />
        {/* Account deletion — App Store Guideline 5.1.1(v). Also on the Privacy
            screen, where App Review couldn't find it. Both call the same
            `useDeleteAccountFlow`. */}
        <DeleteAccountRow onPress={onDeleteAccount} />
        <DrawerRow
          icon={<IconLogout {...iconDefaults({ size: 16 })} />}
          tone="error"
          title={t("account:signOut.action")}
          sub={t("account:menu.signOutSub")}
          onPress={() => setConfirmSignOut(true)}
          testID="sign-out-row"
        />
      </DrawerSection>

      {confirmSignOut ? (
        <SignOutConfirmDialog
          isProcessing={isSigningOut}
          onCancel={() => setConfirmSignOut(false)}
          onConfirm={onSignOut}
        />
      ) : null}
    </SideMenu>
  );
}
