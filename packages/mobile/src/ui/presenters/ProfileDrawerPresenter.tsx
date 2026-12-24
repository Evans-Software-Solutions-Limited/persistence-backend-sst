import type { SupportedLocale } from "@/domain/models/mealprint";
import { Text, View } from "@tamagui/core";
import { useState } from "react";
import { Platform, Pressable } from "react-native";

import { Avatar, Pill, SideMenu } from "@/ui/components/foundation";
import type { PillTone } from "@/ui/components/foundation/tones";
import { DrawerRow } from "@/ui/components/composite";
import { DrawerSection } from "@/ui/components/profile/DrawerSection";
import {
  IconBell,
  IconChevronR,
  IconHealth,
  IconBasket,
  IconLanguage,
  IconLogout,
  IconMedal,
  IconSettings,
  IconTrash,
  IconUser,
  iconDefaults,
} from "@/ui/components/icons";
import { toneHex } from "@/ui/components/foundation/tones";
import { type SubscriptionTierName } from "@/domain/models/subscription";
import { weightInUnit, type WeightUnit } from "@/shared/utils";
import { ModeSwitchCardPresenter } from "./ModeSwitchCardPresenter";
import { SignOutConfirmDialog } from "./SignOutConfirmDialog";
import { currentLanguage } from "@persistence/i18n";
import { useT } from "@/ui/hooks/useT";

/**
 * <ProfileDrawerPresenter> — the ProfileDrawer body (identity + mode-switch +
 * Account / Subscription / Preferences sections + sign-out).
 *
 * Spec: specs/08-profile-settings/design.md § <ProfileDrawerPresenter>
 *       + § Revised 2026-05-31 (real hooks / routes / tall height)
 *       specs/08-profile-settings/requirements.md STORY-001/002/004/005/006/007
 * Source: extra.jsx:7–108.
 *
 * PER-242 (canvas FA9 / FC8): it opens from the left as a <SideMenu>. Same
 * rows in the same order as the bottom sheet had, straight on the panel with
 * hairlines between them instead of a box round each.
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
      return "TRAINER";
  }
}

// Pill tone for the same. Trainer tiers use violet; premium uses gold.
export function tierPillTone(tier: SubscriptionTierName): PillTone {
  switch (tier) {
    case "free":
      return "neutral";
    case "premium":
    case "premium_plus":
      return "gold";
    case "individual_trainer":
    case "start_up_coach_plus":
    case "coach":
    case "coach_pro":
      return "trainer";
  }
}

function fmtDate(date: Date): string {
  // DD/MM/YYYY — matches the prototype's "Ends 01/06/2026".
  // Use UTC components: `expiresAt` is a UTC ISO timestamp, and reading it
  // via the local getters silently shifts the date back a day for any
  // negative-offset timezone (PR #94 medium-severity find).
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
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
  expiresAt?: Date;
  planDescription: string;
};

export type ProfileDrawerPresenterProps = {
  visible: boolean;
  onClose: () => void;
  profile?: ProfileDrawerProfile;
  subscription?: ProfileDrawerSubscription;
  /** Undefined until 06-progress-goals ships useGetAchievements. */
  achievementsCount?: number;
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
  onOpenAchievements: () => void;
  onOpenHealth: () => void;
  onOpenSubscription: () => void;
  onOpenNotifications: () => void;
  onOpenSettings: () => void;
  /** Left out while there is only one language to choose (PER-246). */
  onOpenLanguage?: () => void;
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
function DeleteAccountSection({ onPress }: { onPress: () => void }) {
  const t = useT();
  return (
    <DrawerSection title={t("account:menu.deletionSection")}>
      <DrawerRow
        icon={
          <IconTrash
            {...iconDefaults({ size: 16 })}
            color={toneHex("error").base}
          />
        }
        title={t("account:menu.deleteAccount")}
        sub={t("account:menu.deleteAccountSub")}
        onPress={onPress}
        testID="row-delete-account"
        accessibilityLabel={t("account:menu.deleteAccount")}
      />
    </DrawerSection>
  );
}

export function ProfileDrawerPresenter({
  visible,
  onClose,
  profile,
  subscription,
  achievementsCount,
  healthConnected,
  mode,
  isTrainerEligible,
  clientCount,
  isSigningOut = false,
  profileErrored = false,
  onRetryProfile,
  onSwitchMode,
  onOpenProfile,
  onOpenAchievements,
  onOpenHealth,
  onOpenSubscription,
  onOpenNotifications,
  onOpenSettings,
  onOpenLanguage,
  foodMarket,
  onOpenFoodMarket,
  onDeleteAccount,
  onSignOut,
}: ProfileDrawerPresenterProps) {
  const t = useT();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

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
                  borderColor: "rgba(255,255,255,0.16)",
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
        <DeleteAccountSection onPress={onDeleteAccount} />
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
          badge={mode === "coach" ? t("coachMode") : undefined}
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
              <Pill tone={tierPillTone(subscription.tier)} size="xs">
                {tierBadge(subscription.tier) as string}
              </Pill>
            ) : null}
            {subscription?.inTrial ? (
              // Numberless — the pill shows a user is IN a trial (real backend
              // `inTrial`), but we don't fabricate a day count: the real length
              // comes from Apple's offer, not a client constant.
              <Pill tone="ember" size="xs">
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

      {/* Account section */}
      <DrawerSection title={t("account:menu.account")}>
        <DrawerRow
          icon={<IconUser {...iconDefaults({ size: 16 })} />}
          title={t("account:menu.profileDetails")}
          sub={profileDetailsSub(profile)}
          onPress={onOpenProfile}
          testID="row-profile-details"
        />
        <DrawerRow
          icon={<IconMedal {...iconDefaults({ size: 16 })} />}
          title={t("account:menu.achievements")}
          // Badge the count of unlocked achievements once there's at least one;
          // a fresh account (0 / undefined) keeps the neutral "View" framing to
          // match the encouraging empty states on the screen itself.
          sub={
            achievementsCount
              ? t("account:menu.unlocked", { number: achievementsCount })
              : t("account:menu.viewAchievements")
          }
          trailing={
            achievementsCount ? (
              <Pill tone="gold" size="xs">
                {String(achievementsCount)}
              </Pill>
            ) : undefined
          }
          onPress={onOpenAchievements}
          testID="row-achievements"
        />
        <DrawerRow
          icon={<IconHealth {...iconDefaults({ size: 16 })} />}
          title={t("account:menu.health")}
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
                backgroundColor="$success"
                testID="health-connected-dot"
              />
            ) : undefined
          }
          onPress={onOpenHealth}
          testID="row-health"
        />
      </DrawerSection>

      {/* Subscription section — a flat row like the ones above, with no icon. */}
      {subscription ? (
        <DrawerSection title={t("account:menu.subscription")}>
          <Pressable
            onPress={onOpenSubscription}
            accessibilityRole="button"
            accessibilityLabel={t("account:menu.manageSubscription")}
            testID="subscription-card-pressable"
            style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}
          >
            <View
              testID="subscription-card"
              flexDirection="row"
              alignItems="center"
              gap={12}
              // As tall as the card it was: 12 and its 1pt edge.
              paddingVertical={13}
              minHeight={52}
            >
              <View flex={1}>
                <View
                  flexDirection="row"
                  gap={6}
                  alignItems="center"
                  marginBottom={4}
                >
                  <Pill tone={tierPillTone(subscription.tier)} size="xs">
                    {tierBadge(subscription.tier) ?? t("account:menu.free")}
                  </Pill>
                  {subscription.expiresAt ? (
                    <Text fontFamily="$body" fontSize={11} color="$text3">
                      {t("account:menu.ends", {
                        date: fmtDate(subscription.expiresAt),
                      })}
                    </Text>
                  ) : null}
                </View>
                <Text fontFamily="$body" fontSize={13} color="$text2">
                  {subscription.planDescription}
                </Text>
              </View>
              <IconChevronR {...iconDefaults({ size: 14 })} color="#8A8A98" />
            </View>
          </Pressable>
        </DrawerSection>
      ) : null}

      {/* Preferences section */}
      <DrawerSection title={t("account:menu.preferences")}>
        <DrawerRow
          icon={<IconBell {...iconDefaults({ size: 16 })} />}
          title={t("notifications")}
          sub={t("account:menu.dailyReminder")}
          onPress={onOpenNotifications}
          testID="row-notifications"
        />
        <DrawerRow
          icon={<IconSettings {...iconDefaults({ size: 16 })} />}
          title={t("account:menu.privacy")}
          sub={t("account:menu.privacySub")}
          onPress={onOpenSettings}
          testID="row-settings"
        />
        {onOpenLanguage ? (
          <DrawerRow
            icon={<IconLanguage {...iconDefaults({ size: 16 })} />}
            title={t("language.title")}
            sub={t(`language.${currentLanguage()}`)}
            onPress={onOpenLanguage}
            testID="row-language"
          />
        ) : null}
        {onOpenFoodMarket ? (
          <DrawerRow
            icon={<IconBasket {...iconDefaults({ size: 16 })} />}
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
      </DrawerSection>

      {/* Account deletion — App Store Guideline 5.1.1(v). The action also lives
          on the Privacy screen (Preferences → Privacy above), which is where it
          shipped originally; App Review couldn't find it there, so it gets a
          named row on the drawer itself. Both entry points call the same
          `useDeleteAccountFlow`, so the confirm copy can't drift between them.
          This row is a deliberate departure from the legacy drawer (which has
          no such row) — required by the guideline, not a redesign. */}
      <DeleteAccountSection onPress={onDeleteAccount} />

      {/* Sign out — extra.jsx:98–104. Sits at the foot of the menu when the
          rows leave room (canvas FA9). */}
      <View flexGrow={1} />
      <Pressable
        onPress={() => setConfirmSignOut(true)}
        accessibilityRole="button"
        accessibilityLabel={t("account:signOut.action")}
        testID="sign-out-row"
        style={({ pressed }) => ({
          marginTop: 12,
          paddingVertical: 14,
          borderWidth: 1,
          borderColor: "rgba(248,113,113,0.4)",
          borderRadius: 12,
          opacity: pressed ? 0.8 : 1,
          alignItems: "center",
          justifyContent: "center",
        })}
      >
        <View
          flexDirection="row"
          alignItems="center"
          justifyContent="center"
          gap={8}
        >
          <IconLogout
            {...iconDefaults({ size: 14 })}
            color={toneHex("error").base}
          />
          <Text
            fontFamily="$display"
            fontWeight="600"
            fontSize={13}
            color="$error"
          >
            {t("account:signOut.action")}
          </Text>
        </View>
      </Pressable>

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
