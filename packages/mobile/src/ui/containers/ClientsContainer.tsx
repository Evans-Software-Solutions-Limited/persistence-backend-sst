import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { StyleSheet, View } from "react-native";
import {
  router,
  useFocusEffect,
  useLocalSearchParams,
  type Href,
} from "expo-router";
import { showPopUp } from "@/ui/components/foundation";
import { Button } from "@/ui/components/Button";
import { ErrorState } from "@/ui/components/ErrorState";
import { ScreenShell } from "@/ui/components/ScreenShell";
import { FeatureGatePrompt } from "@/ui/components/subscription/FeatureGatePrompt";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import {
  useFeatureGate,
  computeClientSeatVerdict,
  nextTrainerTierUp,
} from "@/ui/hooks/useFeatureGate";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useMySubscription } from "@/ui/hooks/useMySubscription";
import { useGetTrainerClients } from "@/ui/hooks/useGetTrainerClients";
import { useRespondToClientRequest } from "@/ui/hooks/useTrainerInviteCodes";
import { useModeSwitch } from "@/ui/hooks/useModeSwitch";
import { useInvitedClients } from "@/ui/hooks/useCoachClientProfiles";
import { profileInitials } from "@/domain/services/coachClientProfiles.service";
import { InvitedListPresenter } from "@/ui/presenters/coachClients/InvitedListPresenter";
import { inviteLine } from "@/ui/containers/coachClients/InvitedClientContainer";
import { coachClientRoutes } from "@/ui/containers/coachClients/routes";
import { CLIENT_THREAD_PREFIX } from "@/application/notifications/chatPushRoute";
import { usePalette } from "@/ui/theme/ColourMode";
import { ClientsListPresenter } from "@/ui/presenters/coach/ClientsListPresenter";
import type { ClientFilter } from "@/domain/services/clientRoster.service";
import { ClientMusclesContainer } from "@/ui/containers/coachTraining/ClientMusclesContainer";
import { ClientWeeklySummaryContainer } from "@/ui/containers/coachClients/ClientWeeklySummaryContainer";
import { useT } from "@/ui/hooks/useT";

/**
 * Trainer "Clients" tab container — the client roster (M8 / 10-trainer-features
 * Clients-list slice). Replaces the M10.5 Wave 2 `ComingSoon` placeholder with
 * the real roster, behind the unchanged feature gate.
 *
 * Four rendering branches:
 *
 *  - Subscription cache hasn't loaded → spinner (with the athlete escape).
 *  - Subscription request failed with nothing cached → retry/error state
 *    with the athlete escape, never the paywall (PER-77).
 *  - `useFeatureGate('trainer_clients')` denies → paywall card.
 *  - Allowed → the live roster: cache-first `useGetTrainerClients()` wired into
 *    <ClientsListPresenter> with local search + filter-pill state.
 *
 * The header `+` opens Add client (PER-125, canvas C11f: Who · Set up ·
 * Invite); invited clients show in their own section above the roster and
 * open the invited client (C11i). Row press pushes the per-client detail
 * route.
 *
 * Coach Mode Phase 8 (invite/QR): a `clientId` search param (from the
 * redeem-notification deep link `persistencemobile://clients?clientId=…`)
 * resets the filter to "All" so the just-joined (client-initiated pending)
 * client is visible rather than hidden by another pill — no scroll-to, just
 * don't hide it. PER-188 (C8c): the filter pills replace the old Active /
 * All / Archive control; "All" (the default) shows pending clients too. Accept/decline for those rows
 * is wired to `useRespondToClientRequest`; a successful accept/decline
 * refreshes the roster (mirrors `onInvite`'s refresh-on-success pattern). A
 * 402 at coach-accept (client-seat cap) reuses the SAME no-seats alert copy
 * as the invite-sheet's 402 branch.
 *
 * Spec: specs/10-trainer-features/requirements.md STORY-002;
 *       specs/milestones/M8-coach/CLIENTS_LIST_BRIEF.md (Frontend slice);
 *       specs/milestones/M8-coach/PHASE_8_INVITE_QR_BRIEF.md (Phase 8).
 */
export function ClientsContainer() {
  const { color } = usePalette();
  const t = useT();
  const { storage } = useAdapters();
  const { session } = useAuth();
  const subQuery = useMySubscription();
  const gate = useFeatureGate("trainer_clients");
  const roster = useGetTrainerClients();
  const { switchMode } = useModeSwitch();
  const respondToClient = useRespondToClientRequest();

  const { clientId } = useLocalSearchParams<{ clientId?: string }>();
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<ClientFilter>("all");
  const [pendingActionIds, setPendingActionIds] = useState<Set<string>>(
    new Set(),
  );

  const refreshRoster = roster.refresh;

  // A deep-linked clientId (from the redeem-notification tap) must surface the
  // just-joined PENDING client — which only shows under the "All" pill. The
  // Clients tab stays mounted, so a tap while already on it (with another pill
  // selected) updates `clientId` reactively but not the filter. Reset it here
  // so the affordance appears on the already-mounted path too (Phase 8 —
  // Inspector Brad).
  //
  // Also refresh the roster here (QA-14b): a client who joined by code
  // arrives at this deep link via a push notification while the Clients tab
  // may already be mounted underneath — without a refresh here the new
  // pending row wouldn't appear until the next focus or a manual pull, i.e.
  // the user would need to restart/re-navigate to see the client they just
  // tapped through to see.
  useEffect(() => {
    if (!clientId) return;
    setFilter("all");
    void refreshRoster();
  }, [clientId, refreshRoster]);

  const clients = useMemo(() => roster.data ?? [], [roster.data]);
  const activeCount = useMemo(
    () => clients.filter((c) => c.status === "active").length,
    [clients],
  );

  // Client-slot cap (mirrors the backend trainer_clients gate). Drives the
  // "N OF M SEATS" eyebrow, the disabled invite, and the no-seats warning.
  const subscription = subQuery.data ?? null;
  const seat = useMemo(
    () => computeClientSeatVerdict(subscription, activeCount),
    [subscription, activeCount],
  );

  // Re-fetch on refocus (spec 25 coach↔client offboarding AC-1.3) — a client
  // removed from Client Detail invalidates the roster cache and navigates
  // back here; this screen stays mounted underneath (expo-router keeps the
  // previous stack entry alive), so without a focus-driven refresh the
  // removed row and stale seat count would otherwise linger until the 5-
  // minute staleness window lapses. Skip the FIRST focus — it coincides with
  // the hook's own mount-time fetch — mirrors ClientDetailContainer.
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      void refreshRoster();
    }, [refreshRoster]),
  );

  const userId = session?.userId ?? null;

  // Invalidate the roster's SQLite slot before re-fetching (QA-14b): the
  // cache-first `useCachedResource` read otherwise happily serves the
  // stale-but-not-yet-expired roster back while the refresh is in flight
  // (and if the refresh silently no-ops for any reason, the stale cache
  // would linger even longer). Forcing the slot stale means the re-read
  // that follows can't paper over a failed refresh.
  const invalidateAndRefresh = useCallback(() => {
    if (userId) storage.invalidateTrainerClients(userId);
    void refreshRoster();
  }, [storage, userId, refreshRoster]);

  // PER-125 (C11f): + opens Add client (Who · Set up · Invite). The new
  // client shows in the Invited section straight away (offline too).
  const onInvite = useCallback(() => {
    router.push(coachClientRoutes.add());
  }, []);
  const invited = useInvitedClients({ enabled: gate.allowed });
  const invitedSection = (
    <InvitedListPresenter
      rows={(invited.data ?? []).map((p) => ({
        id: p.id,
        name: p.displayName,
        initials: profileInitials(p.displayName),
        line: p.goal ?? inviteLine(p.invite, p.status),
      }))}
      onOpen={(profileId) => router.push(coachClientRoutes.invited(profileId))}
    />
  );

  // "Change subscription" from the at-cap warning → subscription selection,
  // pre-selecting the next trainer tier up when there is one.
  const onUpgrade = useCallback(() => {
    const cycle = subscription?.billingCycle ?? "monthly";
    const target = subscription
      ? nextTrainerTierUp(subscription.tierName)
      : null;
    const query = target ? `?tier=${target}&cycle=${cycle}` : `?cycle=${cycle}`;
    router.push(`/(auth)/subscription-selection${query}` as Href);
  }, [subscription]);

  const onOpenClient = useCallback((id: string) => {
    router.push(`/(app)/clients/${id}`);
  }, []);

  // PER-151 (C8c): the expanded row's Message opens the same thread route as
  // the client page header (PER-136), with Clients as the way back.
  const onMessageClient = useCallback(
    (id: string) => {
      router.push({
        pathname: "/(app)/chat/[channelId]",
        params: {
          channelId: `${CLIENT_THREAD_PREFIX}${id}`,
          back: t("coach:words.clientsLabel"),
        },
      } as never);
    },
    [t],
  );

  const onSwitchToAthlete = useCallback(() => {
    void switchMode("athlete");
  }, [switchMode]);

  const respondMutate = respondToClient.mutate;
  const handleRespond = useCallback(
    async (relationshipId: string, action: "accept" | "decline") => {
      setPendingActionIds((prev) => new Set(prev).add(relationshipId));
      const result = await respondMutate(relationshipId, action);
      setPendingActionIds((prev) => {
        const next = new Set(prev);
        next.delete(relationshipId);
        return next;
      });
      if (result.ok) {
        // `respondToClientRelationship` is a direct-online call (no sync
        // queue involvement) — the mutation has already resolved on the
        // server by the time we get here, so invalidate-then-refresh runs
        // strictly after it, in order.
        invalidateAndRefresh();
        return;
      }
      // Same client-slot cap backstop + copy as the invite-sheet's 402
      // branch — one underlying cap, one user-facing message. The coach is
      // the actor here (accepting a client-initiated pending), so a 402
      // entitlement denial is the expected shape (mirrors #195/#196).
      if (result.error.code === "entitlement_denied") {
        showPopUp(t("coach:clients.noSeats"), t("coach:clients.noSeatsBody"));
        return;
      }
      showPopUp(
        t("coach:clients.error"),
        result.error.message || t("coach:clients.updateFailed"),
      );
    },
    [respondMutate, invalidateAndRefresh, t],
  );
  const onAcceptClient = useCallback(
    (relationshipId: string) => {
      void handleRespond(relationshipId, "accept");
    },
    [handleRespond],
  );
  const onDeclineClient = useCallback(
    (relationshipId: string) => {
      void handleRespond(relationshipId, "decline");
    },
    [handleRespond],
  );

  // Subscription cache not resolved yet — defensive spinner. Once the query
  // lands the gate's `reason: 'unknown'` falls through to a real verdict on
  // the next render.
  //
  // PER-77: the spinner carries the strand-guard escape. On a poor
  // connection the request can stall for a long time (or stay disabled
  // behind the cold-start bootstrap), and switching to athlete mode must
  // never wait on the coach entitlement.
  if (subQuery.isPending) {
    return (
      <ScreenShell template="tab" title={t("coach:words.clientsLabel")}>
        <View style={styles.loading} testID="clients-loading">
          <LoadingSpinner size="lg" color={color.$primaryText} />
          <Button
            label={t("coach:clients.athleteMode")}
            onPress={onSwitchToAthlete}
            variant="ghost"
            testID="clients-loading-switch-athlete"
          />
        </View>
      </ScreenShell>
    );
  }

  // PER-77: the request failed and there is no last-known subscription. That
  // is "unavailable", not a confirmed denial — the backend answers a user
  // without a plan with a synthesised free shape, so a real denial always
  // arrives as data. Don't show the trainer paywall for a network failure;
  // offer Retry plus the way back to athlete mode. Paid coach access is still
  // withheld (no roster renders without a verdict).
  if (subQuery.data === undefined) {
    return (
      <ScreenShell template="tab" title={t("coach:words.clientsLabel")}>
        <View style={styles.errorWrapper} testID="clients-subscription-error">
          <ErrorState
            message={t("coach:clients.planFailed")}
            onRetry={() => void subQuery.refetch()}
            secondaryLabel={t("coach:clients.athleteMode")}
            onSecondary={onSwitchToAthlete}
            testID="clients-subscription-error-state"
          />
        </View>
      </ScreenShell>
    );
  }

  if (!gate.allowed) {
    return (
      <ScreenShell template="tab" title={t("coach:words.clientsLabel")}>
        <View style={styles.gateWrapper} testID="clients-gate">
          <FeatureGatePrompt {...gate.gateProps} />
        </View>
      </ScreenShell>
    );
  }

  return (
    <ClientsListPresenter
      clients={clients}
      activeCount={activeCount}
      searchQuery={searchQuery}
      onSearchChange={setSearchQuery}
      filter={filter}
      onFilterChange={setFilter}
      isLoading={
        (roster.isRefreshing || (roster.isStale && roster.error === null)) &&
        roster.data === null
      }
      isRefreshing={roster.isRefreshing}
      error={roster.error}
      onRefresh={refreshRoster}
      onInvite={onInvite}
      onOpenClient={onOpenClient}
      onSwitchToAthlete={onSwitchToAthlete}
      clientLimit={seat.limit}
      atCap={seat.atCap}
      onUpgrade={onUpgrade}
      onAcceptClient={onAcceptClient}
      onDeclineClient={onDeclineClient}
      pendingActionIds={pendingActionIds}
      invitedSection={invitedSection}
      onMessageClient={onMessageClient}
      rowSlots={(clientId) => ({
        // PER-128: the headline and area lines, made and cached on read.
        aiSummary: (
          <ClientWeeklySummaryContainer
            clientId={clientId}
            clientName={clients.find((c) => c.id === clientId)?.name ?? null}
            place="row"
          />
        ),
        // PER-142: the small Worked map, top muscles, "+N more" and PRs.
        muscles: (
          <ClientMusclesContainer
            clientId={clientId}
            clientName={clients.find((c) => c.id === clientId)?.name ?? null}
            place="row"
          />
        ),
      })}
    />
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  errorWrapper: {
    flex: 1,
  },
  gateWrapper: {
    flex: 1,
    padding: 24,
    justifyContent: "center",
  },
});
