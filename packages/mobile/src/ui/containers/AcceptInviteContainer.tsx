import { t } from "@persistence/i18n";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Linking } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { showPopUp } from "@/ui/components/foundation";
import { trainPlanRoute } from "@/ui/navigation/trainPlan";
import { useAcceptInviteCode } from "@/ui/hooks/useTrainerInviteCodes";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useMyCoaches } from "@/ui/hooks/useMyCoaches";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useLeaveAfterSave } from "@/ui/hooks/useLeaveAfterSave";
import { usePendingInvite } from "@/state/pending-invite";
import { useUserMode } from "@/state/user-mode";
import { CONSENT_VERSION, PRIVACY_POLICY_URL } from "@/domain/models/consent";
import {
  NOTHING_SHARED,
  withEveryArea,
  type SharingArea,
} from "@/domain/models/sharingAreas";
import {
  firstName,
  readyLine,
  type InvitePreview,
} from "@/domain/models/myCoaching";
import type { AcceptInviteCodeApiError } from "@/domain/models/trainerInviteCode";
import {
  inviteCodeResolver,
  inviteConsentResolver,
  type InviteCodeValues,
  type InviteConsentValues,
} from "@/ui/forms/inviteForms";
import { AcceptInvitePresenter } from "@/ui/presenters/AcceptInvitePresenter";
import { InvitePreviewPresenter } from "@/ui/presenters/InvitePreviewPresenter";
import { coachInitials } from "@/ui/presenters/coaching/coachingKit";
import { useT } from "@/ui/hooks/useT";

/**
 * <AcceptInviteContainer> — the athlete's invite flow (PER-126, APP-A3):
 *
 *   enter code → preview (C11j: who, what's ready, what they'll see,
 *   one consent tick) → accept.
 *
 * Reached from You → "Have a coach's code?" or a
 * `persistencemobile://accept-invite?code=…` deep link (`?code=` pre-fills).
 *
 * Looking a code up and accepting it both need a connection; offline the
 * screens say so and the buttons are disabled. With a personal code the
 * relationship is active straight away (`relationshipStatus: "active"`), so
 * the athlete is told "You're connected with <coach>" and lands on the Coach
 * tab (C11k). A general code still creates a request the coach accepts.
 *
 * 28-coach-data-sharing-consent: accepting is the explicit-consent moment.
 * The C11j tick is never pre-ticked and resets for every preview. PER-212:
 * the area rows start unticked too, reset with it, and are sent with the
 * accept; the athlete can change them later from the Coach tab.
 */
export function AcceptInviteContainer() {
  const t = useT();
  const router = useRouter();
  const leaveAfterSave = useLeaveAfterSave();
  const params = useLocalSearchParams<{ code?: string }>();
  const { api, storage } = useAdapters();
  const { session } = useAuth();
  const accept = useAcceptInviteCode();
  const online = useOnlineStatus();
  // Only refreshed by hand after a personal accept, so the Coach tab is there
  // when we land on it; no fetch on mount.
  const myCoaches = useMyCoaches({ enabled: false });

  // Join and Accept are react-hook-forms (PER-147). A refused lookup lands on
  // the code field; the consent tick must be ticked.
  const codeForm = useForm<InviteCodeValues>({
    resolver: inviteCodeResolver,
    defaultValues: { code: (params.code ?? "").toUpperCase() },
  });
  const code = codeForm.watch("code");
  const errorMessage = codeForm.formState.errors.code?.message ?? "";
  const consentForm = useForm<InviteConsentValues>({
    resolver: inviteConsentResolver,
    defaultValues: { agreed: false, areas: { ...NOTHING_SHARED } },
  });
  const agreed = consentForm.watch("agreed");
  const areas = consentForm.watch("areas");
  const [isLooking, setIsLooking] = useState(false);
  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [acceptError, setAcceptError] =
    useState<AcceptInviteCodeApiError | null>(null);
  const [expired, setExpired] = useState(false);
  // Accepted, still loading the coach before leaving: keep Accept disabled so
  // a second tap can't re-submit (Inspector Brad, #547).
  const [finishing, setFinishing] = useState(false);

  // We've arrived on the redeem screen (the code, if any, is now in the URL) —
  // clear the auth-flow stash so it can't resurface on a later sign-in.
  useEffect(() => {
    usePendingInvite.getState().clearPendingCode();
  }, []);

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace("/(app)/(tabs)/you");
  }, [router]);

  const lookUp = useCallback(
    async ({ code: typed }: InviteCodeValues) => {
      if (!online) return;
      setIsLooking(true);
      const result = await api.getInvitePreview(typed.trim());
      setIsLooking(false);
      if (result.ok) {
        setPreview(result.value);
        // The ticks reset for every preview.
        consentForm.reset({ agreed: false, areas: { ...NOTHING_SHARED } });
        setAcceptError(null);
        setExpired(false);
        return;
      }
      codeForm.setError("code", {
        type: "server",
        message: previewErrorCopy(result.error),
      });
    },
    [api, online, codeForm, consentForm],
  );

  const onCancelPreview = useCallback(() => {
    setPreview(null);
    onBack();
  }, [onBack]);

  const onToggleAgree = useCallback(
    () =>
      consentForm.setValue("agreed", !consentForm.getValues("agreed"), {
        shouldDirty: true,
      }),
    [consentForm],
  );

  const onToggleArea = useCallback(
    (area: SharingArea) =>
      consentForm.setValue(
        `areas.${area}`,
        !consentForm.getValues(`areas.${area}`),
        { shouldDirty: true },
      ),
    [consentForm],
  );

  const onToggleAllAreas = useCallback(
    (on: boolean) =>
      consentForm.setValue(
        "areas",
        withEveryArea(consentForm.getValues("areas"), on),
        { shouldDirty: true },
      ),
    [consentForm],
  );

  const onOpenPrivacyPolicy = useCallback(() => {
    // Best-effort: a Linking failure must not block the consent flow.
    Linking.openURL(PRIVACY_POLICY_URL).catch(() => {});
  }, []);

  const handleAccept = useCallback(
    async (values: InviteConsentValues) => {
      if (!preview || !online) return;
      if (isPastExpiry(preview)) {
        setExpired(true);
        return;
      }
      setAcceptError(null);
      const result = await accept.mutate(
        code.trim(),
        true,
        CONSENT_VERSION,
        values.areas,
      );

      if (result.ok) {
        const data = result.value;
        if (data.relationshipStatus === "active") {
          // Personal code: connected now. Load the coach before landing on
          // Train › Plan, which only shows while someone coaches you.
          setFinishing(true);
          await myCoaches.refresh({ silent: true });
          // Plan shows the coach only once they're cached (every
          // `useMyCoaches` re-reads synchronously on write). If that read
          // failed, land on You.
          const userId = session?.userId;
          const cached = userId ? storage.getCachedMyCoaches(userId) : null;
          const hasCoach =
            cached?.coaches.some(
              (c) => c.relationshipId === data.relationshipId,
            ) ?? false;
          // Open on the coach just accepted (with an existing coach it would be
          // the last chip), as a fresh navigation (Inspector Brad, #547).
          // Train is athlete-mode only; a trainer still in coach mode
          // (QR / deep link) would be bounced Home too (Inspector Brad, #547).
          leaveAfterSave(() =>
            router.replace(
              (hasCoach && useUserMode.getState().mode === "athlete"
                ? trainPlanRoute({ coachId: data.relationshipId })
                : "/(app)/(tabs)/you") as never,
            ),
          );
          showPopUp(t("coach:join.connected", { name: data.trainerName }));
          return;
        }
        // General code (or a backend without `relationshipStatus`): the coach
        // still has to accept.
        showPopUp(
          t("coach:join.sentTitle"),
          t("coach:join.sentBody", { name: data.trainerName }),
          [
            {
              text: t("coach:words.ok"),
              onPress: () => leaveAfterSave(onBack),
            },
          ],
        );
        return;
      }

      if (result.error.acceptCode === "invalid_code" && isPastExpiry(preview)) {
        setExpired(true);
        return;
      }
      setAcceptError(result.error);
    },
    [
      preview,
      online,
      accept,
      code,
      myCoaches,
      router,
      onBack,
      session,
      storage,
      leaveAfterSave,
      t,
    ],
  );

  if (preview) {
    const name = preview.coach.name;
    return (
      <InvitePreviewPresenter
        coachName={name}
        coachFirstName={firstName(name)}
        initials={coachInitials(name) || "?"}
        readyLine={readyLine(preview.ready)}
        agreed={agreed}
        areas={areas}
        onToggleArea={onToggleArea}
        onToggleAllAreas={onToggleAllAreas}
        isSubmitting={accept.isPending || finishing}
        isOffline={!online}
        isExpired={expired}
        errorMessage={
          acceptError
            ? acceptErrorCopy(acceptError, firstName(preview.coach.name))
            : ""
        }
        onToggleAgree={onToggleAgree}
        onAccept={() => void consentForm.handleSubmit(handleAccept)()}
        onCancel={onCancelPreview}
        onOpenPrivacyPolicy={onOpenPrivacyPolicy}
      />
    );
  }

  return (
    <AcceptInvitePresenter
      code={code}
      onCodeChange={(v) => codeForm.setValue("code", v, { shouldDirty: true })}
      isSubmitting={isLooking}
      errorMessage={errorMessage}
      onSubmit={() => void codeForm.handleSubmit(lookUp)()}
      onBack={onBack}
      isOffline={!online}
    />
  );
}

function isPastExpiry(p: InvitePreview): boolean {
  return new Date(p.expiresAt).getTime() <= Date.now();
}

function isConnectionError(e: AcceptInviteCodeApiError): boolean {
  return e.code === "network" || e.code === "timeout";
}

/** Inline copy for a failed code lookup. */
export function previewErrorCopy(e: AcceptInviteCodeApiError): string {
  if (isConnectionError(e)) return t("coach:join.offline");
  switch (e.acceptCode) {
    case "invalid_code":
      return t("coach:join.invalid");
    case "rate_limited":
      return t("coach:join.acceptTooMany");
    default:
      return e.message || t("coach:join.checkFailed");
  }
}

/** Inline copy for a failed accept, on the C11j screen. */
export function acceptErrorCopy(
  e: AcceptInviteCodeApiError,
  coachFirstName: string,
): string {
  if (isConnectionError(e)) return t("coach:join.acceptOffline");
  switch (e.acceptCode) {
    case "invalid_code":
      return t("coach:join.stopped", { name: coachFirstName });
    case "coach_client_limit_reached":
      return t("coach:join.full");
    case "exists":
      return t("coach:join.already");
    case "code_already_used":
      return t("coach:join.used");
    case "self_invite":
      return t("coach:join.own");
    case "rate_limited":
      return t("coach:join.acceptTooMany");
    case "consent_required":
      // Unreachable from this screen (Accept needs the tick), typed defensively.
      return t("coach:forms.consent");
    default:
      return e.message || t("coach:join.acceptFailed");
  }
}
