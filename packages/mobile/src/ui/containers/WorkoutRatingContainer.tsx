import { showPopUp } from "@/ui/components/foundation";
import { useDiscardWorkout } from "@/ui/hooks/useDiscardWorkout";
import { completeTogetherSession } from "@/application/commands/session/complete-together-session.command";
/**
 * WorkoutRatingContainer — owns the rating-screen submit. Reads the
 * in-progress session via `useActiveSession`; on Submit fires
 * `completeSessionCommand({ rating, notes })` which flips status to
 * `completed`, builds the bulk-record payload, and queues the flush.
 * Then routes to the Summary screen for stats display.
 *
 * Spec: specs/05-active-session/requirements.md STORY-006
 */

import { t as translate } from "@persistence/i18n";
import { AppState } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "@/adapters/api";
import { completeSessionCommand } from "@/application/commands/session";
import { processSyncQueue } from "@/application/commands/sync.command";
import { useActiveWorkout } from "@/state/active-workout";
import { useActiveSession } from "@/ui/hooks/useActiveSession";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useAuth } from "@/ui/hooks/useAuth";
import { useT } from "@/ui/hooks/useT";
import { WorkoutRatingPresenter } from "@/ui/presenters/WorkoutRatingPresenter";
import type { SummaryTogether } from "@/ui/presenters/SessionSummaryPresenter";
import { useOwnPerson } from "@/ui/hooks/useOwnPerson";
import { rosterSeen } from "@/ui/state/togetherRosterSeen";
import type { Adapters } from "@/shared/types";
import {
  captureTogetherFinishFailure,
  captureTogetherFinishStop,
} from "@/lib/sentry";

/**
 * How long a Together finish may run before it is reported as not settling.
 * The command alone polls the server up to 15 times a second apart, plus the
 * time each of those requests takes, so a slow connection can pass this and
 * still succeed.
 */
export const TOGETHER_FINISH_REPORT_MS = 30_000;

export function WorkoutRatingContainer() {
  const t = useT();
  const { storage, auth, togetherLobby, togetherCloud } = useAdapters();
  const params = useLocalSearchParams<{
    mode?: string;
    groupFinish?: string;
    localSessionId?: string;
  }>();
  const { session: authSession } = useAuth();
  const { session: activeSession, userId } = useActiveSession();
  const latest = userId ? storage.getLatestSession(userId) : null;
  const ratingOwner = useRef<{ userId: string; id: string } | null>(null);
  if (userId && ratingOwner.current?.userId !== userId)
    ratingOwner.current = null;
  if (userId && activeSession && !ratingOwner.current)
    ratingOwner.current = { userId, id: activeSession.id };
  const expectedId = params.localSessionId ?? ratingOwner.current?.id;
  const session =
    (activeSession?.id === expectedId ? activeSession : null) ??
    (latest?.together && latest.id === expectedId ? latest : null);
  const confirmDiscard = useDiscardWorkout(userId, session?.id);
  const own = useOwnPerson(userId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submitting = useRef(false);
  const owner = useRef(userId);
  owner.current = userId;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // Race-guard: bounce back ONLY after auth has resolved AND no
  // in-progress session is present. Routing back while auth is still
  // pending would unmount the screen before the user could interact.
  const authResolved = authSession !== undefined && authSession !== null;
  useEffect(() => {
    if (authResolved && !session && !submitting.current) {
      // A Together finish that lands here closes again at once, which to the
      // athlete is a button that did nothing.
      if (params.mode || params.groupFinish)
        captureTogetherFinishStop("rating-without-workout", {
          mode: params.mode ?? "group-finish",
          hadLocalSessionId: !!params.localSessionId,
        });
      router.back();
    }
  }, [
    authResolved,
    session,
    params.mode,
    params.groupFinish,
    params.localSessionId,
  ]);

  const onSubmit = useCallback(
    (rating: number, notes: string) => {
      if (!userId || submitting.current) return;
      submitting.current = true;
      setIsSubmitting(true);
      // The summary shows the effort and who trained together; the live
      // session closes on the way there, so both travel as route params.
      const summary = {
        pathname: "/(app)/session/summary",
        params: {
          rating: String(rating),
          ...(session?.together
            ? (() => {
                const together = togetherRoster(
                  userId,
                  session.together.transport === "cloud",
                  togetherLobby,
                  togetherCloud,
                  session.together.sessionId,
                );
                return together ? { together: JSON.stringify(together) } : {};
              })()
            : {}),
        },
      } as never;
      if (session?.together) {
        const onScreen = () => mounted.current && owner.current === userId;
        const isCurrent = () =>
          onScreen() && storage.getLatestSession(userId)?.id === session.id;
        const stop = {
          mode: params.mode ?? "finish",
          transport: session.together.transport ?? "nearby",
          togetherSessionId: session.together.sessionId,
        };
        // Once this screen has navigated away the submit lock stays on: letting
        // go of it re-renders a screen with no workout, which then goes back a
        // second time.
        let leaving = false;
        // A finish that neither succeeds nor fails shows only the spinner. The
        // screen and app state tell a real hang from a phone that was put down.
        const unsettled = setTimeout(
          () =>
            captureTogetherFinishStop("finish-not-settled", {
              ...stop,
              onScreen: onScreen(),
              appState: AppState.currentState,
            }),
          TOGETHER_FINISH_REPORT_MS,
        );
        void completeTogetherSession(
          {
            storage,
            workout: togetherLobby?.workout,
            shared: togetherLobby?.shared,
            localSharingAuthority: () => {
              const status = togetherLobby?.workout?.status(userId, session.id);
              const live = togetherLobby?.getSnapshot();
              const host = live?.members.find((m) => m.host);
              if (
                !status ||
                status.sessionId !== session.together?.sessionId ||
                !live ||
                !["hosting", "joined", "reconnecting"].includes(live.phase) ||
                !host
              )
                return null;
              if (!["active", "reconnecting"].includes(status.sharing)) {
                // A locally persisted closure stops new sharing before its send
                // is acknowledged. Keep replaying that exact event on retry.
                const closureMode =
                  params.mode === "finish_all"
                    ? "finish_all"
                    : host.userId === userId
                      ? "save_own"
                      : "leave";
                let retryOwnClosure = false;
                try {
                  retryOwnClosure =
                    (params.mode === "finish_all" ||
                      params.mode === "save_own") &&
                    !!togetherLobby?.shared
                      ?.getSnapshot()
                      .closures.some(
                        (closure) =>
                          closure.userId === userId &&
                          closure.mode === closureMode,
                      );
                } catch {
                  // The controller wrapper can outlive its disposed engine.
                  return null;
                }
                if (!retryOwnClosure) return null;
              }
              return { sessionId: status.sessionId, hostUserId: host.userId };
            },
            isLocalHost: () =>
              togetherLobby?.getSnapshot().role === "host" &&
              togetherLobby
                .getSnapshot()
                .members.some((m) => m.userId === userId && m.host),
            cloud: togetherCloud,
            userId,
            localSessionId: session.id,
            // The command checks the workout itself and names that failure
            // ("workout-changed"); this only answers for the screen and account.
            isCurrent: onScreen,
          },
          { rating, notes, mode: params.mode },
        )
          .then(async (saved) => {
            if (!isCurrent()) return;
            // The durable result has closed the active session before navigation.
            await useActiveWorkout.getState().end();
            if (!isCurrent()) return;
            void togetherLobby?.cancel().catch(() => {});
            void processSyncQueue(storage, auth, getApiBaseUrl()).catch(
              () => {},
            );
            if (saved.status === "cancelled") {
              storage.clearActiveSession(userId);
              leaving = true;
              router.dismissAll();
            } else {
              leaving = true;
              router.replace(summary);
            }
          })
          .catch((error: unknown) => {
            // Only a screen that has gone, or a changed account, stays quiet.
            // A workout that changed underneath the finish is the very thing
            // the command refuses with ("workout-changed"), so gating on
            // `isCurrent()` here swallowed that error whole: no message, no
            // request, and a Submit button locked for good.
            // Reported even after the athlete has left a finish that hung;
            // "account-changed" is only what the command says once the screen
            // itself has gone.
            if (
              onScreen() ||
              !(error instanceof Error && error.message === "account-changed")
            )
              captureTogetherFinishFailure(error, params.mode);
            if (!onScreen()) return;
            const workoutGone = !isCurrent();
            showPopUp(
              t("train:sessionRating.keptTitle"),
              error instanceof Error && error.message === "review-required"
                ? t("train:sessionRating.reviewRequired")
                : t("train:sessionRating.saveUnconfirmed"),
              [
                {
                  text: t("train:sessionRating.ok"),
                  // Beside "Review", OK is the safe answer.
                  ...(error instanceof Error &&
                  error.message === "review-required"
                    ? { style: "cancel" as const }
                    : {}),
                },
                ...(error instanceof Error &&
                error.message === "review-required"
                  ? [
                      {
                        text: t("train:sessionRating.review"),
                        onPress: () => {
                          if (isCurrent())
                            router.push({
                              pathname:
                                session.together?.transport === "cloud"
                                  ? "/(app)/session/together-cloud-review"
                                  : "/(app)/session/together-review",
                              params: { localSessionId: session.id },
                            } as never);
                        },
                      },
                    ]
                  : []),
              ],
            );
            // This screen rates a workout that is no longer the current one,
            // so there is nothing left on it to retry.
            if (workoutGone) {
              leaving = true;
              router.back();
            }
          })
          .finally(() => {
            clearTimeout(unsettled);
            if (onScreen() && !leaving) {
              submitting.current = false;
              setIsSubmitting(false);
            }
          });
        return;
      }
      // Capture the coach on-behalf context BEFORE end() clears the pointer.
      // Present only for a coach-run Start-live session (M18).
      const withClient = useActiveWorkout.getState().active?.withClient ?? null;
      const result = completeSessionCommand(
        { storage, userId },
        {
          rating,
          notes: notes.trim() || null,
          onBehalfClientId: withClient?.id ?? null,
        },
      );
      if (!result.ok && result.error.kind === "together_completion_pending") {
        submitting.current = false;
        setIsSubmitting(false);
        showPopUp(t("train:sessionRating.savedLocally"), result.error.message);
        return;
      }
      // STORY-009 AC 9.4 — the session is finalized (or already was), so
      // clear the useActiveWorkout UI-state slice. Idempotent + safe in both
      // branches (under Hybrid Option A the slice is usually already empty;
      // this also drops the M8/M18 withClient/retroactive trainer context).
      void useActiveWorkout.getState().end();

      // Coach Start-live returns to Client Detail (NOT the athlete PR-summary
      // screen — that cache is keyed by the coach's own userId and the
      // on-behalf flush is deliberately gated out of it). Clear the local
      // session so no ghost bar lingers, then dismiss the session modals back
      // to Client Detail, whose focus effect refreshes the now-completed
      // occurrence.
      const goCoachHome = () => {
        storage.clearActiveSession(userId);
        router.dismissAll();
      };

      if (!result.ok) {
        // No active session → already finalized. Route the user somewhere
        // sensible anyway (Client Detail for the coach, summary otherwise).
        submitting.current = false;
        setIsSubmitting(false);
        if (withClient) {
          goCoachHome();
        } else {
          router.replace(summary);
        }
        return;
      }
      // Kick off an inline sync drain BEFORE routing — the user just
      // tapped Submit, which is the canonical "save my workout now"
      // signal, but `useSyncWorker` only fires on mount + AppState →
      // active. Without this push, the bulk-record POST sits in the
      // queue forever (until the user backgrounds + foregrounds the
      // app or relaunches), and the Summary screen's `cacheRecordResponse`
      // poll falls through to the local-prediction em-dash + dropped
      // count.
      //
      // Fire-and-forget: the Summary container's existing 500ms poll
      // catches the cache write whenever it lands. Errors here are
      // already logged + the per-entry retry path inside
      // processSyncQueue handles transient failures. Awaiting the
      // drain would defeat V2's offline-first invariant (Submit must
      // not block on the network).
      void processSyncQueue(storage, auth, getApiBaseUrl()).catch((err) => {
        console.warn("[WorkoutRatingContainer] post-submit drain failed:", err);
      });

      if (withClient) {
        goCoachHome();
        return;
      }
      // Replace (not push) so the back stack doesn't accumulate
      // /rate → /summary indefinitely if the user re-finishes.
      router.replace(summary);
    },
    [
      userId,
      session,
      storage,
      auth,
      togetherLobby,
      togetherCloud,
      params.mode,
      t,
    ],
  );

  const onBack = useCallback(() => {
    router.back();
  }, []);

  if (!session) {
    // Auth still resolving OR no session — render nothing; the
    // useEffect above bounces if/when we confirm there's no session.
    return null;
  }

  const group =
    (params.mode === "finish_all" || params.groupFinish === "true") &&
    session.together
      ? session.together.transport === "cloud"
        ? togetherCloud
            ?.getSnapshot()
            .snapshot?.participants.map((member, index) => ({
              id: member.userId,
              name:
                member.userId === userId
                  ? t("train:sessionRating.you")
                  : (member.displayName ??
                    t("train:sessionRating.athlete", { number: index + 1 })),
              own: member.userId === userId,
              avatarUrl:
                member.userId === userId
                  ? (own.avatarUrl ?? member.avatarUrl)
                  : member.avatarUrl,
              ...(member.userId === userId
                ? { avatarName: own.name || member.displayName || "" }
                : {}),
            }))
        : togetherLobby?.getSnapshot().members.map((member, index) => ({
            id: member.userId,
            name:
              member.userId === userId
                ? t("train:sessionRating.you")
                : (togetherLobby.shared?.getSnapshot().profiles[
                    member.userId
                  ] ?? t("train:sessionRating.athlete", { number: index + 1 })),
            own: member.userId === userId,
            ...(member.userId === userId
              ? { avatarName: own.name, avatarUrl: own.avatarUrl }
              : {}),
          }))
      : undefined;
  return (
    <WorkoutRatingPresenter
      group={group}
      isLoading={isSubmitting}
      initialNotes={session.notes ?? ""}
      onSubmit={onSubmit}
      onBack={onBack}
      onDiscard={session.together ? confirmDiscard : undefined}
    />
  );
}

/**
 * Everyone else in the session, in seat order, for the summary's last page.
 * Online, a closed session lists only this athlete, so the roster seen
 * while it was live stands in.
 */
export function togetherRoster(
  userId: string,
  online: boolean,
  lobby: Adapters["togetherLobby"],
  cloud: Adapters["togetherCloud"],
  sessionId?: string,
): SummaryTogether | null {
  if (online) {
    const live = cloud?.getSnapshot().snapshot?.participants ?? [];
    const people =
      live.length > 1 || !sessionId ? live : (rosterSeen(sessionId) ?? live);
    const others = people.filter((p) => p.userId !== userId);
    if (!others.length) return null;
    return {
      self: people.find((p) => p.userId === userId)?.displayName ?? "",
      names: others.map(
        (p) =>
          p.displayName ??
          translate("train:sessionRating.athlete", {
            number: people.indexOf(p) + 1,
          }),
      ),
      connection: "Online",
    };
  }
  const members = lobby?.getSnapshot().members ?? [];
  if (members.length < 2) {
    // Leave or End cancelled the lobby: use the seats seen while it was live.
    const seen = sessionId ? rosterSeen(sessionId) : null;
    const others = seen?.filter((p) => p.userId !== userId) ?? [];
    if (!seen || !others.length) return null;
    return {
      self: seen.find((p) => p.userId === userId)?.displayName ?? "",
      names: others.map(
        (p) =>
          p.displayName ??
          translate("train:sessionRating.athlete", {
            number: seen.indexOf(p) + 1,
          }),
      ),
      connection: "Nearby",
    };
  }
  const others = members.filter((m) => m.userId !== userId);
  if (!others.length) return null;
  let profiles: Readonly<Record<string, string>> = {};
  try {
    profiles = lobby?.shared?.getSnapshot().profiles ?? {};
  } catch {
    // A disposed engine has no names left; seats still read.
  }
  return {
    self: profiles[userId] ?? "",
    names: others.map(
      (m) =>
        profiles[m.userId] ??
        translate("train:sessionRating.athlete", {
          number: members.indexOf(m) + 1,
        }),
    ),
    connection: "Nearby",
  };
}
