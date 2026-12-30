import { useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Linking } from "react-native";
import { showPopUp } from "@/ui/components/foundation";
import {
  PrivacySettingsPresenter,
  type PrivacyVisibility,
} from "@/ui/presenters/PrivacySettingsPresenter";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useDeleteAccountFlow } from "@/ui/hooks/useDeleteAccountFlow";
import { useProfilePage } from "@/ui/hooks/useProfilePage";
import {
  canRequestSystemTracking,
  denyMetaAttributionConsent,
  getMetaAttributionConsent,
  grantMetaAttributionConsent,
  isMetaAttributionConfigured,
} from "@/application/analytics/metaAttribution";
import {
  answerFor,
  dropPendingAnswer,
  lastKnownEmailOn,
  rememberEmailOn,
  sendPendingAnswer,
  setSignedInEmail,
} from "@/application/emailUpdates/emailUpdates";
import { updateProfileCommand } from "@/application/commands/update-profile.command";
import { t } from "@persistence/i18n";

/**
 * M12: Privacy Settings container.
 *
 * Wires the visibility picker to the V2 profile API: reads
 * `isProfilePublic` from the cached profile-page payload, writes via
 * `api.updateProfile({ isProfilePublic })`, and invalidates the profile
 * cache so the Profile tab re-fetches the new value on focus.
 *
 * PORT-GAP: legacy stored `profile_visibility` as a 3-state string
 * (private/friends/public). V2 has only the boolean. The container maps
 * private→false, public→true. See PrivacySettingsPresenter header for
 * the full gap note.
 */

export function PrivacySettingsContainer() {
  const router = useRouter();
  const { api, storage } = useAdapters();
  const { session, isLoading } = useAuth();
  const profilePage = useProfilePage();

  const cachedIsPublic = profilePage.payload?.profile.isProfilePublic ?? null;
  const cachedShowTemplateWorkouts = profilePage.payload
    ? profilePage.payload.profile.showTemplateWorkouts !== false
    : null;
  const hydrated = cachedIsPublic !== null;

  // PER-266: "Email updates". `null` until the position is known.
  const [emailUpdatesOn, setEmailUpdatesOn] = useState<boolean | null>(null);
  const [emailUpdatesFailed, setEmailUpdatesFailed] = useState(false);
  const emailTouchedRef = useRef(false);
  const emailSavingRef = useRef(false);
  const userId = session?.userId ?? null;
  const email = session?.email || null;
  // A held answer only goes out while its own address is signed in. Not while
  // this is still reading the session: "don't know yet" is not "signed out",
  // and saying so would stop an answer that is on its way.
  if (!isLoading) setSignedInEmail(email);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    // A save made while this was loading wins over what it read.
    const stale = () => !current || emailTouchedRef.current;
    void (async () => {
      const known = await lastKnownEmailOn(userId);
      if (known !== null && !stale()) setEmailUpdatesOn(known);
      if (email) await sendPendingAnswer(api, email);
      const answer = await api.getEmailUpdates();
      if (!answer.ok || stale()) return;
      const on = answer.value.status === "on";
      setEmailUpdatesOn(on);
      await rememberEmailOn(userId, on);
    })();
    return () => {
      current = false;
    };
  }, [api, email, userId]);

  const onSetEmailUpdates = useCallback(
    async (wants: boolean) => {
      if (!userId || emailSavingRef.current) return;
      emailSavingRef.current = true;
      emailTouchedRef.current = true;
      setEmailUpdatesFailed(false);
      setEmailUpdatesOn(wants);
      const saved = await api.setEmailUpdates(answerFor(wants, "app_settings"));
      // A reply that was lost may still have been saved, so ask. The switch
      // stays locked meanwhile: a late answer must not undo a newer choice.
      const real = saved.ok ? saved : await api.getEmailUpdates();
      emailSavingRef.current = false;
      if (!real.ok || (!saved.ok && (real.value.status === "on") !== wants)) {
        // Back to its real position; if that can't be read, as it was.
        setEmailUpdatesOn(real.ok ? real.value.status === "on" : !wants);
        setEmailUpdatesFailed(true);
        AccessibilityInfo.announceForAccessibility(
          t("account:emailUpdates.saveFailed"),
        );
        return;
      }
      const on = real.value.status === "on";
      setEmailUpdatesOn(on);
      // This is the newest answer: nothing older may overwrite it.
      if (email) await dropPendingAnswer(email);
      await rememberEmailOn(userId, on);
    },
    [api, email, userId],
  );

  const [isProfilePublic, setIsProfilePublic] = useState<boolean>(
    cachedIsPublic ?? false,
  );
  const [metaAttributionEnabled, setMetaAttributionEnabled] = useState(false);
  const [showTemplateWorkouts, setShowTemplateWorkouts] = useState(
    cachedShowTemplateWorkouts ?? true,
  );
  const templatePreferenceTouchedRef = useRef(false);

  useEffect(() => {
    void getMetaAttributionConsent().then((value) => {
      setMetaAttributionEnabled(value === "granted");
    });
  }, []);

  // Seed local state once the cached payload arrives. Same pattern as
  // EditProfileContainer — cache-first hydration so a user coming in
  // from the Profile tab never sees the spinner.
  useEffect(() => {
    if (cachedIsPublic !== null) {
      setIsProfilePublic(cachedIsPublic);
    }
  }, [cachedIsPublic]);

  useEffect(() => {
    if (
      cachedShowTemplateWorkouts !== null &&
      !templatePreferenceTouchedRef.current
    ) {
      setShowTemplateWorkouts(cachedShowTemplateWorkouts);
    }
  }, [cachedShowTemplateWorkouts]);

  const onSetShowTemplateWorkouts = useCallback(
    (enabled: boolean) => {
      if (!session?.userId || enabled === showTemplateWorkouts) return;

      templatePreferenceTouchedRef.current = true;
      setShowTemplateWorkouts(enabled);
      const result = updateProfileCommand(
        { storage, userId: session.userId },
        { showTemplateWorkouts: enabled },
      );
      if (!result.ok) {
        setShowTemplateWorkouts(!enabled);
        showPopUp(
          t("account:support.error"),
          t("account:privacy.libraryFailed"),
        );
        return;
      }

      // The app-level sync worker observes the enqueue and drains it through
      // its single-flight path. Starting a second inline drain here would let
      // rapid toggles claim separate rows concurrently and reorder intent.
    },
    [session?.userId, showTemplateWorkouts, storage],
  );

  const handleUpdateVisibility = useCallback(
    async (next: PrivacyVisibility) => {
      const nextIsPublic = next === "public";
      if (nextIsPublic === isProfilePublic) {
        // No-op — user tapped the row that's already selected. Skip the
        // round trip to avoid spurious cache invalidations.
        return;
      }
      // Optimistic update — flip the toggle immediately, revert on error.
      const prev = isProfilePublic;
      setIsProfilePublic(nextIsPublic);
      const result = await api.updateProfile({
        isProfilePublic: nextIsPublic,
      });
      if (!result.ok) {
        setIsProfilePublic(prev);
        showPopUp(
          t("account:support.error"),
          t("account:privacy.updateFailed"),
        );
        return;
      }
      if (session?.userId) {
        storage.invalidateProfilePage(session.userId);
      }
    },
    [api, storage, session?.userId, isProfilePublic],
  );

  const onBack = useCallback(() => {
    router.back();
  }, [router]);

  const onOpenPrivacyPolicy = useCallback(() => {
    router.push("/(app)/profile/privacy" as never);
  }, [router]);

  const onOpenTerms = useCallback(() => {
    router.push("/(app)/profile/terms" as never);
  }, [router]);

  // App Store Guideline 5.1.1(v): in-app account deletion. The flow itself
  // lives in `useDeleteAccountFlow` because the Profile drawer offers the same
  // action — one implementation, two entry points.
  const onDeleteAccount = useDeleteAccountFlow();

  /**
   * Turning this on asks iOS, via App Tracking Transparency, and nothing else
   * — the switch is a settings control, not a permission prompt (Guideline
   * 5.1.2(i)).
   *
   * iOS presents that dialog once per install, so once it has been answered
   * this switch can no longer grant tracking and would otherwise spring back
   * unexplained. The dialog below therefore STATES a fact and offers to open
   * iOS Settings; it must never read as the app asking permission to track,
   * which is what got 1.1.2 (49) rejected. Keep the title a statement, and
   * keep "tracking" out of any affirmative-sounding button.
   *
   * `wasPresentable` is used ONLY to tell whether iOS actually presented the
   * dialog on this tap. Why the attempt failed comes from the returned
   * `MetaGrantOutcome`, not from re-probing the permission afterwards: a
   * granted-then-failed activation leaves ATT determined exactly as a decline
   * does, so re-probing reported "declined" for a real failure and then sent
   * the user to Settings to allow something already allowed.
   */
  const onSetMetaAttributionEnabled = useCallback(async (enabled: boolean) => {
    if (enabled) {
      const wasPresentable = await canRequestSystemTracking();
      const outcome = await grantMetaAttributionConsent();
      setMetaAttributionEnabled(outcome === "activated");
      if (outcome === "activated") return;

      if (outcome === "pending") {
        showPopUp(
          t("account:privacy.notShown"),
          t("account:privacy.notShownBody"),
        );
        return;
      }

      if (outcome === "failed") {
        showPopUp(
          t("account:privacy.enableFailed"),
          t("account:privacy.saveFailed"),
        );
        return;
      }

      // Declined. If iOS just showed the dialog, that is the user's answer and
      // needs no follow-up. If it could not be shown, the only remaining
      // control lives in iOS Settings, so say where.
      if (!wasPresentable) {
        showPopUp(
          t("account:privacy.noLongerAsks"),
          t("account:privacy.noLongerAsksBody"),
          [
            { text: t("close"), style: "cancel" },
            {
              text: t("account:privacy.openSettings"),
              onPress: () => {
                void Linking.openSettings().catch(() => undefined);
              },
            },
          ],
        );
      }
    } else {
      const revoked = await denyMetaAttributionConsent();
      setMetaAttributionEnabled(!revoked);
      if (!revoked) {
        showPopUp(
          t("account:privacy.changeFailed"),
          t("account:privacy.saveFailed"),
        );
      }
    }
  }, []);

  return (
    <PrivacySettingsPresenter
      isLoading={!hydrated}
      isProfilePublic={isProfilePublic}
      onUpdateVisibility={handleUpdateVisibility}
      onBack={onBack}
      onOpenPrivacyPolicy={onOpenPrivacyPolicy}
      onOpenTerms={onOpenTerms}
      onDeleteAccount={onDeleteAccount}
      emailUpdatesOn={emailUpdatesOn ?? false}
      emailUpdatesReady={emailUpdatesOn !== null}
      emailUpdatesFailed={emailUpdatesFailed}
      onSetEmailUpdates={onSetEmailUpdates}
      metaAttributionAvailable={isMetaAttributionConfigured()}
      metaAttributionEnabled={metaAttributionEnabled}
      onSetMetaAttributionEnabled={onSetMetaAttributionEnabled}
      showTemplateWorkouts={showTemplateWorkouts}
      onSetShowTemplateWorkouts={onSetShowTemplateWorkouts}
    />
  );
}
