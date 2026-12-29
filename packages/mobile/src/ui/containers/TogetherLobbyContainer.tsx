import {
  rememberEmptyRows,
  sharesEmptyRows,
} from "@/ui/state/togetherEmptyRowsSeen";
import type { WeightUnit } from "@/shared/utils";
import { togetherInvitationLink } from "@/adapters/together/invitationLink";
import { hostDetailsFrom } from "@/adapters/together/planDetails";
import { withSharedExerciseNames } from "@/adapters/together/adoptSharedPlan";
import { invitationPayload } from "@/application/together/invitation";
import { applyNearbyConsent } from "@/application/together/nearbyConsent";
import { TogetherScannerPresenter } from "@/ui/presenters/TogetherScannerPresenter";
import { TogetherStartRow } from "@/ui/presenters/TogetherStartRow";
import {
  TogetherWorkoutRow,
  togetherMemberTone,
} from "@/ui/presenters/TogetherWorkoutRow";
import { TogetherCloudContainer } from "./TogetherCloudContainer";
import type { TogetherCloudPort } from "@/domain/ports/togetherCloud.port";
import {
  TogetherPartnerPresenter,
  togetherPartnerAccess,
} from "@/ui/presenters/TogetherPartnerPresenter";
import { useTogetherPartnerOutbox } from "@/ui/hooks/useTogetherPartnerOutbox";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import { useTogetherSharing } from "@/ui/hooks/useTogetherSharing";
import {
  nearbySharingBase,
  nearbySharingWrites,
  sharingPeople,
} from "@/ui/presenters/togetherSharing";
import {
  endedCopy,
  leaveFailedCopy,
  TogetherLeaveSheet,
  hostEndedCopy,
  leftCopy,
  loggedSets,
  unsentFor,
} from "@/ui/presenters/TogetherLeaveSheet";
import { rememberNearbyRoster } from "@/ui/state/togetherRosterSeen";
import { TogetherToast } from "@/ui/presenters/TogetherToast";
import { TOGETHER_INVITE_QR } from "@/ui/presenters/TogetherInvitePresenter";
import {
  TogetherOnlineSheetPresenter,
  togetherOnlineSheetTitle,
  type TogetherOnlineSheetMode,
} from "@/ui/presenters/TogetherOnlineSheetPresenter";
import { TogetherStartSheet } from "@/ui/presenters/TogetherStartSheet";
import { TOGETHER_NEARBY_ENABLED } from "@/domain/models/togetherNearby";
import { TogetherJoinRequestBar } from "@/ui/presenters/TogetherJoinRequestBar";
import { useTogetherSettings } from "@/state/together-settings";
import { togetherAppState } from "@/adapters/together/promptLifecycle";
import { Linking, Share, Platform } from "react-native";
import { TogetherSharingPresenter } from "@/ui/presenters/TogetherSharingPresenter";
import type {
  TogetherPreviousRow,
  TogetherSharingConsent,
} from "@/domain/ports/togetherShared.port";
import type { TogetherWorkoutStatus } from "@/domain/ports/togetherWorkout.port";
import { router } from "expo-router";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { View, Text } from "@tamagui/core";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Clipboard from "expo-clipboard";
import { TogetherInvitationQr } from "@/ui/presenters/TogetherInvitationQr";
import type {
  TogetherLobbyAudience,
  TogetherLobbyPort,
} from "@/domain/ports/togetherLobby.port";
import type { WorkoutSession } from "@/domain/models/session";
import { BottomSheet, Btn, showPopUp } from "@/ui/components/foundation";
import {
  TogetherLobbyPresenter,
  togetherErrorCopy,
  togetherWorkoutCopy,
  type TogetherLobbyScreen,
} from "@/ui/presenters/TogetherLobbyPresenter";
import { isDiagnosticsAllowed } from "@/diagnostics/allowed";
import { shareTogetherLog } from "@/diagnostics/together/togetherLog";
import { usePalette } from "@/ui/theme/ColourMode";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";

/** Staging and development only: the lobby can share the Together log. */
const shareDiagnostics = isDiagnosticsAllowed()
  ? () => void shareTogetherLog()
  : undefined;

/** Native failure codes that mean the radio or its permission is off (canvas 1b "Can't host nearby"). */
const RADIO_OFF =
  /permission|wifi|lan_unavailable|nearby_unavailable|discovery|advertising|listener/i;
/** A one-tap Online start that could not begin; the solo workout carries on. */
export const onlineStartFailedCopy = () => t("together:lobby.startFailed");
/** "keeps your 4 logged sets" on the solo strip; "your sets stay yours" before any set. */
export function startRowDetail(workout: WorkoutSession | null | undefined) {
  const logged = loggedSets(workout);
  return logged
    ? t("together:lobbyRow.keeps", { count: logged })
    : t("together:lobbyRow.yours");
}
/** The strip's status line: who is here and whether it is in sync. */
export function liveStatus(
  members: number,
  sharing: TogetherWorkoutStatus["sharing"] | undefined,
  /** Seats taken: a guest who finished or left keeps theirs (#522). */
  seats: number = members,
): { status: string; tone: "live" | "warn" | "muted" } {
  if (sharing === "reconnecting" || sharing === "paused")
    return { status: togetherWorkoutCopy(sharing), tone: "warn" };
  if (sharing === "local-only")
    return { status: togetherWorkoutCopy(sharing), tone: "muted" };
  // "Waiting for people" only while a seat is free to wait for.
  return members > 1 || seats >= 4
    ? { status: t("together:status.inSync", { number: members }), tone: "live" }
    : {
        status: t("together:status.waiting", { number: seats }),
        tone: "muted",
      };
}

/**
 * Who is still training here (PER-60). A guest who leaves, or finishes their
 * own workout, publishes a closure and drops their link, but keeps their seat
 * in the signed roster, so the strip, partner tabs and sharing go by closures.
 * The host stays: their closure ends the session for everyone.
 */
export function presentMembers<M extends { userId: string; host: boolean }>(
  members: readonly M[],
  closures: readonly { userId: string }[] | undefined,
  accountId: string,
): M[] {
  const departed = new Set((closures ?? []).map((c) => c.userId));
  return members.filter(
    (m) => m.host || m.userId === accountId || !departed.has(m.userId),
  );
}

/** Mounted only by the disabled-by-default capability. Signing keys stay in the adapter. */
export function TogetherLobbyContainer({
  lobby,
  cloud,
  workoutName,
  displayName,
  avatarUrl = null,
  exerciseNames = {},
  accountId,
  localSessionId,
  getWorkout,
  getPrevious,
  refreshPrevious,
  onAdoptPlan,
  onRestorePersonal,
  onDiscardWorkout,
  children,
  initialHostAudience: requestedHostAudience,
  allowNewSharing = true,
  initialHostConnection: requestedHostConnection = "local",
  onConsumeHostIntent,
  weightUnit,
}: {
  /** The athlete's weight-display preference for partner sets (PER-98). */
  weightUnit?: WeightUnit;
  initialHostAudience?: TogetherLobbyAudience;
  allowNewSharing?: boolean;
  initialHostConnection?: "local" | "online";
  onConsumeHostIntent?: () => void;
  lobby: TogetherLobbyPort;
  cloud?: TogetherCloudPort;
  workoutName: string;
  displayName?: string;
  /** This athlete’s own photo. Nearby never sends it to other phones. */
  avatarUrl?: string | null;
  exerciseNames?: Readonly<Record<string, string>>;
  accountId: string;
  localSessionId?: string;
  getWorkout?: () => WorkoutSession | null;
  getPrevious?: () => readonly TogetherPreviousRow[];
  refreshPrevious?: (
    isCurrent: () => boolean,
  ) => Promise<readonly TogetherPreviousRow[] | null>;
  onRestorePersonal?: (draft: WorkoutSession) => void;
  onDiscardWorkout?: () => void;
  onAdoptPlan?: (
    plan: import("@/domain/ports/togetherShared.port").TogetherSharedPlan,
    mode: "append" | "replace-empty",
  ) => void;
  /** `partnerView` is set while a partner's avatar is selected on the strip. */
  children?: (row: ReactNode, partnerView?: ReactNode) => ReactNode;
}) {
  const { color, pick } = usePalette();
  const t = useT();
  // Nearby off: every host request is an Online one, and Open nearby (a
  // Nearby-only audience) becomes Training partners.
  const initialHostConnection = TOGETHER_NEARBY_ENABLED
    ? requestedHostConnection
    : "online";
  const initialHostAudience =
    TOGETHER_NEARBY_ENABLED || requestedHostAudience !== "open"
      ? requestedHostAudience
      : "friends";
  const snapshot = useSyncExternalStore(
    (listener) => lobby.subscribe(listener),
    () => lobby.getSnapshot(),
  );
  const own = { name: displayName ?? "", avatarUrl };
  const [, refreshWorkout] = useState(0);
  useEffect(
    () => lobby.workout?.subscribe(() => refreshWorkout((v) => v + 1)),
    [lobby, accountId],
  );
  const workoutStatus = localSessionId
    ? lobby.workout?.status(accountId, localSessionId)
    : null;
  const shared = lobby.shared;
  useEffect(
    () => shared?.subscribe(() => refreshWorkout((v) => v + 1)),
    [shared],
  );
  const sharedSnapshot = shared?.getSnapshot();
  rememberEmptyRows(snapshot.sessionId, sharedSnapshot);
  const members = presentMembers(
    snapshot.members,
    sharedSnapshot?.closures,
    accountId,
  );
  const defaults = useTogetherSettings();
  const [audience, setAudience] = useState<TogetherLobbyAudience>(
    defaults.audience === "friends" ? "invite-only" : defaults.audience,
  );
  const browsingIntent = useRef(false);
  const [screen, setScreen] = useState<TogetherLobbyScreen>("start");
  const [visible, setVisible] = useState(false);
  /** Canvas row 1b: the one sheet opened by Start on the solo strip. */
  const [startOpen, setStartOpen] = useState(false);
  /** Canvas row 4: the strip's settings cog. */
  const [sharingOpen, setSharingOpen] = useState(false);
  const [startingWorkout, setStartingWorkout] = useState(false);
  const [startFailed, setStartFailed] = useState(false);
  /** The audience of the last Nearby start, for Try again; null once the athlete does something else. */
  const [hostTried, setHostTried] = useState<TogetherLobbyAudience | null>(
    null,
  );
  const hostSheet = useRef(false);
  const hostGeneration = useRef(0);
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState<string | null>(null);
  /** Canvas row 3: the strip's Leave or End sheet. */
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [toast, showToast] = useTogetherToast();
  // Fill-in for partners outlives their view: switching back to your own
  // workout or to another partner never drops a queued set.
  const partnerOutbox = useTogetherPartnerOutbox({
    snapshot: shared ? (sharedSnapshot ?? null) : null,
    accountId,
    sessionId: snapshot.sessionId,
    send: (ownerId, operation, observedRevision) =>
      shared
        ? shared.requestDelegatedSet(ownerId, operation, observedRevision)
        : Promise.reject(new Error("permission-changed")),
  });
  const [remote, setRemote] = useState(false);
  /** Set only by an online Start; a Browse-online entry leaves it null. */
  const [hostOnline, setHostOnline] = useState<"friends" | "private" | null>(
    null,
  );
  const [friendsSelected, setFriendsSelected] = useState(
    defaults.audience === "friends",
  );
  const [connection, setConnection] = useState<"local" | "online">(
    defaults.connection,
  );
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const generation = useRef(0);
  const scanned = useRef(false);
  const refreshPreviousRef = useRef(refreshPrevious);
  refreshPreviousRef.current = refreshPrevious;
  const consentRequests = useRef(new Map<string, number>());

  const consumedHostIntent = useRef(false);
  const hostIntentAccount = useRef(accountId);
  const dismiss = () => {
    hostGeneration.current++;
    setStartingWorkout(false);
    consumedHostIntent.current = true;
    if (initialHostAudience) onConsumeHostIntent?.();
    generation.current++;
    setVisible(false);
    setScanning(false);
    setCode("");
    setNotice("");
  };
  const close = () => {
    browsingIntent.current = false;
    dismiss();
    const closeGeneration = generation.current;
    void (async () => {
      try {
        if (
          lobby.shared &&
          (snapshot.phase === "hosting" || snapshot.phase === "joined")
        )
          await lobby.shared.close(
            snapshot.role === "host" ? "save_own" : "leave",
          );
      } finally {
        if (closeGeneration === generation.current) await lobby.cancel();
      }
    })().catch(() => {});
  };
  useEffect(() => {
    const lifetime = generation;
    const hostLifetime = hostGeneration;
    hostGeneration.current++;
    setStartingWorkout(false);
    setStartFailed(false);
    setHostTried(null);
    generation.current++;
    setVisible(false);
    setScanning(false);
    setCode("");
    setNotice("");
    setStartOpen(false);
    setLeaveOpen(false);
    setSharingOpen(false);
    setViewing(null);
    setRemote(false);
    setHostOnline(null);
    browsingIntent.current = false;
    return () => {
      lifetime.current++;
      hostLifetime.current++;
      // Adapter composition owns session lifetime; navigation only ends UI callbacks.
    };
  }, [accountId, lobby]);
  // Presets come from Together settings for this account; the sheet changes them per session only.
  useEffect(() => {
    if (defaults.userId !== accountId) {
      void defaults.rehydrate(accountId);
      return;
    }
    setConnection(defaults.connection);
    setFriendsSelected(defaults.audience === "friends");
    setAudience(
      defaults.audience === "friends" ? "invite-only" : defaults.audience,
    );
    // Rehydrate is the store's own one-shot per account.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [defaults.userId, defaults.connection, defaults.audience, accountId]);
  useEffect(() => {
    const listener = togetherAppState.addEventListener("change", (state) => {
      if (state === "background") {
        setStartOpen(false);
        hostGeneration.current++;
        setStartingWorkout(false);
        consumedHostIntent.current = true;
        if (initialHostAudience) onConsumeHostIntent?.();
        browsingIntent.current = false;
        generation.current++;
        setVisible(false);
        setScanning(false);
        setCode("");
        setNotice("");
      }
    });
    return () => listener.remove();
  }, [initialHostAudience, onConsumeHostIntent]);
  useEffect(() => {
    if (
      (snapshot.phase === "hosting" || snapshot.phase === "joined") &&
      displayName
    ) {
      void lobby.shared?.publishProfile(displayName).catch(() => {});
    }
  }, [snapshot.phase, lobby, displayName, accountId]);
  useEffect(() => {
    if (viewing && !members.some((m) => m.userId === viewing)) setViewing(null);
  }, [members, viewing]);
  // Camera never stays active after selecting or losing authorization.
  useEffect(() => {
    if (snapshot.phase !== "idle") {
      generation.current++;
      setScanning(false);
      setCode("");
    }
  }, [snapshot.phase]);
  useEffect(() => {
    if (snapshot.phase !== "hosting" && snapshot.phase !== "joined") return;
    let active = true;
    const lifetime = generation.current;
    void refreshPreviousRef
      .current?.(() => active && generation.current === lifetime)
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [snapshot.phase, accountId, localSessionId]);
  const invoke = (action: () => Promise<void>) => {
    const current = generation.current;
    setNotice("");
    void (async () => action())().catch((error: unknown) => {
      if (current !== generation.current) return;
      const copy =
        error instanceof Error && error.message === "workout-unsupported"
          ? t("together:error.unsupported")
          : t("together:lobby.actionFailed");
      setNotice(copy);
      // The host sheet has no line for a failed action, so it is said once.
      if (hostSheet.current) showToast(copy);
    });
  };
  /** Grants (or revokes) what one person in the session may see; previous values are published right after. */
  const applyConsent = (recipient: string, consent: TogetherSharingConsent) => {
    const consentGeneration = generation.current;
    const request = (consentRequests.current.get(recipient) ?? 0) + 1;
    consentRequests.current.set(recipient, request);
    const shared = lobby.shared!;
    return applyNearbyConsent({
      shared,
      accountId,
      recipient,
      consent,
      stillCurrent: () =>
        consentGeneration === generation.current &&
        lobby.shared === shared &&
        consentRequests.current.get(recipient) === request,
      getWorkout,
      getPrevious,
      refreshPrevious,
    });
  };
  const grantConsent = (recipient: string, consent: TogetherSharingConsent) =>
    invoke(() => applyConsent(recipient, consent));
  // The stored sharing defaults apply once to each person who joins (canvas row 4, PER-60).
  const defaultGranted = useRef(new Set<string>());
  useEffect(() => {
    if (snapshot.phase !== "hosting" && snapshot.phase !== "joined") {
      defaultGranted.current.clear();
      return;
    }
    // Only this account's stored settings count, once they have been read.
    if (
      !lobby.shared ||
      !accountId ||
      defaults.userId !== accountId ||
      !defaults.hydrated
    )
      return;
    const consent: TogetherSharingConsent = {
      numbers: defaults.sharing.numbers,
      prev: defaults.sharing.previous,
      logging: defaults.sharing.logging,
    };
    const grants = lobby.shared.getSnapshot().grants;
    for (const m of snapshot.members) {
      if (m.userId === accountId || defaultGranted.current.has(m.userId))
        continue;
      defaultGranted.current.add(m.userId);
      if (
        grants.some(
          (g) => g.ownerId === accountId && g.recipientId === m.userId,
        ) ||
        (!consent.numbers && !consent.prev && !consent.logging)
      )
        continue;
      grantConsent(m.userId, consent);
    }
    // grantConsent is recreated each render; the members list drives the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    snapshot.phase,
    snapshot.members,
    accountId,
    lobby.shared,
    defaults.sharing,
    defaults.userId,
    defaults.hydrated,
  ]);
  const startLocalWorkout = async (selectedAudience: TogetherLobbyAudience) => {
    const scope = ++hostGeneration.current;
    const draft = getWorkout?.();
    const promote = !!(lobby.workout && draft);
    setStartingWorkout(true);
    setHostTried(selectedAudience);
    setStartFailed(false);
    setNotice("");
    try {
      if (
        getWorkout &&
        (!draft ||
          draft.userId !== accountId ||
          draft.together ||
          (localSessionId && draft.id !== localSessionId))
      )
        throw new Error("workout-changed");
      // The plan and start time ride in the advert when a workout is open.
      await (draft
        ? lobby.host(workoutName, selectedAudience, hostDetailsFrom(draft))
        : lobby.host(workoutName, selectedAudience));
      if (scope !== hostGeneration.current) return;
      const hosted = lobby.getSnapshot();
      if (hosted.phase !== "hosting" || hosted.role !== "host") return;
      if (!promote) return;
      const fresh = getWorkout?.();
      if (
        !fresh ||
        fresh.userId !== accountId ||
        fresh.id !== draft!.id ||
        fresh.together
      )
        throw new Error("workout-changed");
      await lobby.workout!.promote(fresh);
      if (scope !== hostGeneration.current) return;
      const plan = lobby.workout!.getPlan(accountId, fresh.id);
      if (!plan || !lobby.shared) throw new Error("workout-plan-unavailable");
      if (plan && lobby.shared) {
        lobby.shared.setOwnPlan(plan);
        await lobby.shared.publishOwnActivity();
        await lobby.shared.publishPlan(plan);
      }
    } catch (error) {
      if (scope === hostGeneration.current) {
        setStartFailed(true);
        setNotice(
          error instanceof Error && error.message === "workout-unsupported"
            ? t("together:error.unsupported")
            : t("together:lobby.prepareFailed"),
        );
      }
    } finally {
      if (scope === hostGeneration.current) setStartingWorkout(false);
    }
  };
  const retryHostedPlan = async () => {
    const scope = ++hostGeneration.current;
    setStartingWorkout(true);
    setNotice("");
    try {
      const current = getWorkout?.();
      const host = lobby.getSnapshot();
      if (
        !current ||
        current.userId !== accountId ||
        current.id !== localSessionId ||
        host.phase !== "hosting" ||
        host.role !== "host" ||
        !lobby.workout?.status(accountId, current.id)
      )
        throw new Error("workout-changed");
      const plan = lobby.workout.getPlan(accountId, current.id);
      if (!plan || !lobby.shared) throw new Error("workout-plan-unavailable");
      lobby.shared.setOwnPlan(plan);
      await lobby.shared.publishOwnActivity();
      await lobby.shared.publishPlan(plan);
      if (scope === hostGeneration.current) {
        setStartFailed(false);
      }
    } catch {
      if (scope === hostGeneration.current)
        setNotice(t("together:lobby.shareFailed"));
    } finally {
      if (scope === hostGeneration.current) setStartingWorkout(false);
    }
  };
  useEffect(() => {
    if (!allowNewSharing || !initialHostAudience || consumedHostIntent.current)
      return;
    if (hostIntentAccount.current !== accountId) {
      consumedHostIntent.current = true;
      onConsumeHostIntent?.();
      return;
    }
    // Open is nearby-only; Private and Training partners can start online.
    if (initialHostAudience !== "open" && initialHostConnection === "online") {
      consumedHostIntent.current = true;
      onConsumeHostIntent?.();
      // A cloud workout goes to the Online sheet, which keeps a session
      // that lasts and hosts afresh once it has ended (PER-250).
      const marker = getWorkout?.()?.together;
      if (cloud && getWorkout && (!marker || marker.transport === "cloud")) {
        setHostOnline(
          initialHostAudience === "friends" ? "friends" : "private",
        );
        setRemote(true);
      }
      return;
    }
    setFriendsSelected(initialHostAudience === "friends");
    setAudience(initialHostAudience);
    setScreen("start");
    setVisible(true);
    if (snapshot.phase === "preparing") return;
    consumedHostIntent.current = true;
    onConsumeHostIntent?.();
    if (snapshot.phase === "idle" && !getWorkout?.()?.together)
      void startLocalWorkout(initialHostAudience);
    // An explicit detail-page action is consumed once, never retried by a render or failure.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    initialHostAudience,
    initialHostConnection,
    snapshot.phase,
    accountId,
    allowNewSharing,
  ]);
  const confirmRemoval = (id: string) => {
    const dialogGeneration = generation.current;
    showPopUp(
      t("together:removePerson.title"),
      t("together:removePerson.bodyNearby"),
      [
        {
          text: t("together:removePerson.keep"),
          style: "cancel",
          look: "choice",
        },
        {
          text: t("together:remove"),
          style: "destructive",
          onPress: () => {
            if (dialogGeneration === generation.current)
              invoke(() => lobby.removeParticipant!(id));
          },
        },
      ],
    );
  };
  // A partner hears once when the host ends the session for everyone (their
  // `save_own` closure); closures already there when this mounts are old news.
  const announced = useRef<{ session?: string; seen: Set<string> }>({
    seen: new Set(),
  });
  useEffect(() => {
    const session = snapshot.sessionId ?? undefined;
    if (!session || !sharedSnapshot) return;
    const first = announced.current.session !== session;
    if (first) announced.current = { session, seen: new Set() };
    for (const closure of sharedSnapshot.closures) {
      const key = `${closure.userId}:${closure.mode}`;
      if (announced.current.seen.has(key)) continue;
      announced.current.seen.add(key);
      if (!first && closure.mode === "save_own" && closure.userId !== accountId)
        showToast(
          hostEndedCopy(
            sharedSnapshot.profiles[closure.userId] ??
              t("together:leave.hostStart"),
          ),
        );
    }
  });
  // Leave and End cancel the lobby, which empties its seats: keep the roster
  // for the summary's Trained together page.
  if (["hosting", "joined", "reconnecting"].includes(snapshot.phase))
    rememberNearbyRoster(
      snapshot.sessionId,
      snapshot.members,
      sharedSnapshot?.profiles,
    );
  // Canvas row 4: the cog's three switches, for everyone else in the session.
  const sharingClosed = !!sharedSnapshot?.closures.some(
    (c) =>
      c.userId === accountId ||
      snapshot.members.some((m) => m.host && m.userId === c.userId),
  );
  // Colours and fallback names come from the full roster, so a guest who
  // leaves doesn't shift anyone else's; only who is still here is listed.
  const rosterPeople = sharingPeople(
    snapshot.members,
    accountId,
    (id, seat) =>
      sharedSnapshot?.profiles[id] ??
      t("together:athlete.number", { number: seat + 1 }),
  );
  const people = rosterPeople.filter((person) =>
    members.some((m) => m.userId === person.userId),
  );
  const sharing = useTogetherSharing(
    lobby.shared && sharedSnapshot && snapshot.sessionId && !sharingClosed
      ? {
          sessionId: snapshot.sessionId,
          people,
          base: nearbySharingBase(sharedSnapshot.grants, accountId, people),
          write: async (target, before) => {
            const writes = nearbySharingWrites(
              lobby.shared!.getSnapshot().grants,
              accountId,
              people,
              target,
              before,
            );
            await Promise.all(
              writes.map((w) => applyConsent(w.recipientId, w.consent)),
            );
          },
        }
      : null,
  );
  const hostMember = snapshot.members.find((m) => m.host);
  const hostName = hostMember && sharedSnapshot?.profiles[hostMember.userId];
  const partnerName = (id: string) =>
    sharedSnapshot?.profiles[id] ??
    t("together:athlete.number", {
      number: snapshot.members.findIndex((m) => m.userId === id) + 1,
    });
  /** Leave (guest) or End (host): close our side, stop the lobby, carry on solo. */
  const leave = () => {
    const host = snapshot.role === "host";
    const logged = loggedSets(getWorkout?.());
    const name = hostName;
    const scope = generation.current;
    setLeaveOpen(false);
    void (async () => {
      const id = lobby.getSnapshot().sessionId;
      await lobby.shared?.close(host ? "save_own" : "leave");
      if (scope !== generation.current) return;
      if (id && lobby.getSnapshot().sessionId === id) await lobby.cancel();
      if (scope !== generation.current) return;
      setViewing(null);
      showToast(host ? endedCopy() : leftCopy(name, logged));
    })().catch(() => {
      if (scope === generation.current) showToast(leaveFailedCopy());
    });
  };
  const scan = () => {
    const current = generation.current;
    invoke(async () => {
      const result = permission?.granted
        ? permission
        : await requestPermission();
      if (current !== generation.current) return;
      if (!result.granted) {
        setNotice(t("together:scanner.deniedLobby"));
        return;
      }
      scanned.current = false;
      setScanning(true);
    });
  };
  if (
    cloud &&
    getWorkout &&
    (remote || getWorkout()?.together?.transport === "cloud")
  )
    return (
      <TogetherCloudContainer
        cloud={cloud}
        weightUnit={weightUnit}
        initialHost={hostOnline ?? undefined}
        accountId={accountId}
        workoutName={workoutName}
        own={own}
        getWorkout={getWorkout}
        onLocal={() => {
          setRemote(false);
          setHostOnline(null);
          setFriendsSelected(false);
        }}
        onRestorePersonal={onRestorePersonal}
        onDiscardWorkout={onDiscardWorkout}
      >
        {children}
      </TogetherCloudContainer>
    );
  if (snapshot.phase === "disabled" || (!allowNewSharing && !workoutStatus))
    return (
      <>
        {children?.(null) ?? null}
        <TogetherToast message={toast} />
      </>
    );
  // Canvas row 3: once you have left, or the session has ended, this is an
  // ordinary solo workout. A workout still being recovered keeps its row,
  // which is the way to its review.
  const soloAgain =
    workoutStatus?.sharing === "local-only" &&
    !workoutStatus.recovery &&
    !workoutStatus.recoveryError;
  // A host start traverses idle cleanup, credential preparation and promotion.
  // Keep one cancellable screen until the complete start action settles.
  const startingSession =
    startingWorkout ||
    (!!initialHostAudience &&
      !consumedHostIntent.current &&
      visible &&
      (snapshot.phase === "idle" || snapshot.phase === "preparing") &&
      !(
        initialHostAudience === "friends" && initialHostConnection === "online"
      ));
  const showInvitation =
    (snapshot.phase === "hosting" || snapshot.phase === "reconnecting") &&
    snapshot.role === "host" &&
    !!snapshot.invitation &&
    !startingWorkout &&
    !startFailed;
  // The Online sheet (#682), for a Nearby host too. Guests have no sheet here.
  const sheetMode: TogetherOnlineSheetMode | null = startingSession
    ? "starting"
    : showInvitation
      ? "host"
      : hostTried && snapshot.phase === "unavailable"
        ? "start-failed"
        : null;
  hostSheet.current = visible && sheetMode === "host";
  const invitationLink = () =>
    togetherInvitationLink({
      connection: "local",
      invitation: snapshot.invitation!,
      transport: snapshot.transport ?? "lan",
    });
  /**
   * Nearby off: Start on the solo strip hosts Online at once for Training
   * partners, who join straight in; anyone else joins with the session code.
   */
  const startOnline = () => {
    const scope = generation.current;
    void (async () => {
      if (!cloud || !getWorkout || getWorkout()?.together)
        throw new Error("workout-changed");
      await lobby.cancel();
      if (scope !== generation.current) return;
      setHostOnline("friends");
      setRemote(true);
    })().catch(() => {
      if (scope === generation.current) showToast(onlineStartFailedCopy());
    });
  };
  const live = liveStatus(
    members.length,
    workoutStatus?.sharing,
    snapshot.members.length,
  );
  const requests =
    snapshot.role === "host" && snapshot.phase === "hosting"
      ? snapshot.pending.map((request) => (
          <TogetherJoinRequestBar
            key={request.peerId}
            name={
              sharedSnapshot?.profiles[request.userId] ?? t("together:someone")
            }
            onAdmit={() => invoke(() => lobby.approve(request.peerId))}
            onDeny={() => invoke(() => lobby.decline(request.peerId))}
          />
        ))
      : null;
  const strip = soloAgain ? null : workoutStatus && members.length ? (
    <TogetherWorkoutRow
      toneMembers={snapshot.members}
      members={members.map((m) => ({
        userId: m.userId,
        name: m.userId === accountId ? own.name : partnerName(m.userId),
        ...(m.userId === accountId ? { avatarUrl } : {}),
      }))}
      selectedId={viewing ?? accountId}
      accountId={accountId}
      status={live.status}
      tone={live.tone}
      onSelect={(id) => setViewing(id === accountId ? null : id)}
      onInvite={
        snapshot.role === "host" && snapshot.invitation
          ? () => {
              setVisible(true);
            }
          : undefined
      }
      onSettings={() => setSharingOpen(true)}
      endLabel={
        snapshot.role === "host"
          ? t("together:end")
          : t("together:leave.action")
      }
      onEnd={() => setLeaveOpen(true)}
    />
  ) : snapshot.phase === "idle" && !workoutStatus ? (
    TOGETHER_NEARBY_ENABLED ? (
      <TogetherStartRow
        detail={startRowDetail(getWorkout?.())}
        onStart={() => setStartOpen(true)}
      />
    ) : cloud && getWorkout ? (
      // One tap starts an Online session: no sheet, no choices.
      <TogetherStartRow
        detail={startRowDetail(getWorkout())}
        onStart={startOnline}
      />
    ) : null
  ) : (
    <View
      minHeight={44}
      flexDirection="row"
      alignItems="center"
      gap={8}
      paddingHorizontal={16}
      backgroundColor="$surface"
      testID="together-workout-row"
    >
      <Text flex={1} fontFamily="$body" fontSize={12} color="$text2">
        {workoutStatus
          ? t("together:lobbyRow.mine", {
              status: togetherWorkoutCopy(workoutStatus.sharing),
            })
          : snapshot.phase === "idle"
            ? t("together:lobbyRow.idle")
            : t("together:lobbyRow.lobby")}
      </Text>
      <Btn
        size="sm"
        variant="soft"
        onPress={() => {
          setScreen("start");
          setVisible(true);
        }}
      >
        {t("together:open")}
      </Btn>
    </View>
  );
  const row = requests?.length ? (
    <>
      {strip}
      {requests}
    </>
  ) : (
    strip
  );
  const partnerView =
    !soloAgain && viewing && sharedSnapshot && lobby.shared ? (
      <TogetherPartnerPresenter
        sharesEmptyRows={sharesEmptyRows(snapshot.sessionId, viewing)}
        key={`${accountId}:${viewing}`}
        weightUnit={weightUnit}
        snapshot={sharedSnapshot}
        accountId={accountId}
        ownerId={viewing}
        exerciseNames={withSharedExerciseNames(
          exerciseNames,
          sharedSnapshot.exerciseDefinitions,
        )}
        tone={togetherMemberTone(snapshot.members, accountId, viewing)}
        editable={
          togetherPartnerAccess(sharedSnapshot, viewing, accountId).editable
        }
        outbox={partnerOutbox(viewing)}
      />
    ) : undefined;
  const startFromSheet = () => {
    const selectedAudience: TogetherLobbyAudience = friendsSelected
      ? "friends"
      : audience;
    if (connection === "local" || selectedAudience === "open") {
      const scope = hostGeneration.current + 1;
      void startLocalWorkout(selectedAudience).then(() => {
        if (scope !== hostGeneration.current) return;
        if (lobby.getSnapshot().phase === "hosting") {
          setStartOpen(false);
          setVisible(true);
        }
      });
      return;
    }
    setStartOpen(false);
    invoke(async () => {
      const scope = generation.current;
      if (!cloud || !getWorkout || getWorkout()?.together)
        throw new Error("workout-changed");
      await lobby.cancel();
      if (scope !== generation.current) return;
      setHostOnline(friendsSelected ? "friends" : "private");
      setRemote(true);
    });
  };
  const hostFailure =
    startOpen && snapshot.phase === "unavailable" ? snapshot.error : undefined;
  const wifiOff = !!hostFailure && RADIO_OFF.test(hostFailure);
  return (
    <>
      {children ? (
        children(row, partnerView)
      ) : (
        <>
          {row}
          {partnerView}
        </>
      )}
      {/* Every sheet comes AFTER the workout. The foundation BottomSheet is
          gorhom's non-modal sheet: it draws where it sits in the tree, so a
          sheet placed before the session screen was painted over by the set
          rows and the Finish button (staging, 13 Dec). */}
      {TOGETHER_NEARBY_ENABLED && (
        <TogetherStartSheet
          visible={startOpen && snapshot.phase !== "hosting"}
          onClose={() => {
            setStartOpen(false);
            if (snapshot.phase === "unavailable")
              void lobby.cancel().catch(() => {});
          }}
          connection={connection}
          onConnectionChange={(value) => {
            setConnection(value);
            if (value === "online" && !friendsSelected && audience === "open") {
              setFriendsSelected(true);
            }
          }}
          onlineAvailable={!!cloud && !!getWorkout}
          audience={friendsSelected ? "friends" : audience}
          onAudienceChange={(value) => {
            if (connection === "online" && value === "open") return;
            setFriendsSelected(value === "friends");
            if (value !== "friends") setAudience(value);
          }}
          wifiOff={wifiOff}
          onOpenSettings={() =>
            void Linking.openSettings().catch(() => undefined)
          }
          onRetry={() => {
            void lobby.cancel().catch(() => {});
            setNotice("");
          }}
          busy={startingWorkout}
          notice={
            hostFailure && !wifiOff
              ? togetherErrorCopy(hostFailure, snapshot.transport)
              : startOpen
                ? notice
                : undefined
          }
          onStart={startFromSheet}
        />
      )}
      <TogetherSharingPresenter
        visible={sharingOpen && !soloAgain && !!workoutStatus}
        state={sharing.state}
        onChange={sharing.change}
        // A guest who left still holds a roster seat; the host must still be
        // able to remove them to free it (#522).
        removable={snapshot.role === "host" ? rosterPeople : undefined}
        onRemove={lobby.removeParticipant ? confirmRemoval : undefined}
        onDone={() => {
          setSharingOpen(false);
          sharing.dismiss();
        }}
      />
      <TogetherLeaveSheet
        visible={leaveOpen && !soloAgain && !!workoutStatus}
        role={snapshot.role === "host" ? "host" : "guest"}
        hostName={hostName}
        others={members
          .filter((m) => m.userId !== accountId)
          .map((m) => partnerName(m.userId))}
        loggedSets={loggedSets(getWorkout?.())}
        unsent={unsentFor(
          partnerOutbox.unsent(),
          partnerName,
          members.map((m) => m.userId),
        )}
        onStay={() => setLeaveOpen(false)}
        onConfirm={leave}
      />
      <TogetherToast message={toast} />
      <BottomSheet
        visible={visible}
        onClose={() => {
          if (sheetMode === "starting" || sheetMode === "start-failed") {
            close();
            return;
          }
          dismiss();
          if (browsingIntent.current) {
            browsingIntent.current = false;
            void lobby.cancel().catch(() => {});
          }
        }}
        title={
          sheetMode
            ? togetherOnlineSheetTitle(sheetMode, workoutName)
            : snapshot.phase === "selected"
              ? t("together:consent.title")
              : screen === "join"
                ? t("together:join.title")
                : t("together:title")
        }
        eyebrow={t("together:titleCaps")}
        height={sheetMode && sheetMode !== "host" ? "content" : "tall"}
        contentPadding={sheetMode ? { top: 4, bottom: 28 } : undefined}
      >
        {sheetMode && sheetMode !== "starting" && shareDiagnostics && (
          <Btn full variant="ghost" onPress={shareDiagnostics}>
            {t("together:lobby.shareLog")}
          </Btn>
        )}
        {sheetMode ? (
          <TogetherOnlineSheetPresenter
            mode={sheetMode}
            workoutName={workoutName}
            members={[...members]
              .sort(
                (a, b) =>
                  Number(b.userId === accountId) -
                  Number(a.userId === accountId),
              )
              .map((m) => ({
                id: m.userId,
                name:
                  m.userId === accountId
                    ? t("together:you")
                    : partnerName(m.userId),
                ...(m.userId === accountId
                  ? { avatarName: own.name, avatarUrl }
                  : {}),
              }))}
            qr={
              snapshot.invitation ? (
                <TogetherInvitationQr
                  {...TOGETHER_INVITE_QR}
                  value={invitationLink()}
                />
              ) : undefined
            }
            code={snapshot.invitationCode}
            reconnecting={snapshot.phase === "reconnecting"}
            failedCopy={togetherErrorCopy(
              snapshot.error ?? "unavailable",
              snapshot.transport,
            )}
            requests={requests}
            onShare={() =>
              invoke(async () => {
                const url = invitationLink();
                await Share.share(
                  Platform.OS === "ios" ? { url } : { message: url },
                );
              })
            }
            onCopy={() => {
              if (!snapshot.invitationCode) return;
              void Clipboard.setStringAsync(snapshot.invitationCode)
                .then(() => showToast(t("together:invite.copied")))
                .catch(() => {});
            }}
            // The Nearby QR is there for as long as the session is.
            onShowQr={() => {}}
            onEnd={() => {
              // A session without a workout behind it has nothing to keep.
              if (!workoutStatus) return close();
              dismiss();
              setLeaveOpen(true);
            }}
            onRetry={() => {
              const audience = hostTried ?? "invite-only";
              const scope = generation.current;
              setStartingWorkout(true);
              void lobby
                .cancel()
                .catch(() => {})
                .then(() => {
                  if (scope === generation.current)
                    return startLocalWorkout(audience);
                });
            }}
            onCancel={close}
          />
        ) : (
          <>
            {startFailed && workoutStatus && snapshot.phase === "hosting" && (
              <Btn
                full
                disabled={startingWorkout}
                onPress={() => void retryHostedPlan()}
              >
                {t("together:lobby.retryShare")}
              </Btn>
            )}
            {snapshot.role === "guest" &&
              !workoutStatus &&
              sharedSnapshot?.plan &&
              onAdoptPlan && (
                <View gap={8}>
                  <Text color="$text" fontFamily="$display">
                    {sharedSnapshot.plan.name}
                  </Text>
                  <Text color="$text2">{t("together:lobby.adoptAbout")}</Text>
                  <Btn
                    full
                    variant="outline"
                    onPress={() =>
                      invoke(async () =>
                        onAdoptPlan(sharedSnapshot.plan!, "append"),
                      )
                    }
                  >
                    {t("together:lobby.adoptAdd")}
                  </Btn>
                  {!getWorkout?.()?.exercises.some(
                    (e) => e.sets.length > 0,
                  ) && (
                    <Btn
                      full
                      variant="outline"
                      onPress={() =>
                        invoke(async () =>
                          onAdoptPlan(sharedSnapshot.plan!, "replace-empty"),
                        )
                      }
                    >
                      {t("together:lobby.adoptUse")}
                    </Btn>
                  )}
                </View>
              )}
            <Btn
              full
              variant="ghost"
              onPress={() => {
                dismiss();
                router.push("/(app)/together/partners" as never);
              }}
            >
              {t("together:partners.title")}
            </Btn>
            <TogetherLobbyPresenter
              accountId={accountId}
              athleteNames={{
                ...sharedSnapshot?.profiles,
                [accountId]: displayName ?? t("together:you"),
              }}
              own={own}
              snapshot={snapshot}
              screen={screen}
              code={code}
              notice={notice}
              workoutName={workoutName}
              trainingPartners={{
                selected: friendsSelected,
                onSelect: () => {
                  setFriendsSelected(true);
                  setConnection("local");
                },
              }}
              audience={audience}
              workoutStatus={workoutStatus}
              onDiscard={onDiscardWorkout}
              onReview={
                localSessionId
                  ? () => {
                      dismiss();
                      router.push({
                        pathname: "/(app)/session/together-review",
                        params: { localSessionId },
                      } as never);
                    }
                  : undefined
              }
              onPromote={
                lobby.workout && getWorkout
                  ? () =>
                      invoke(async () => {
                        const session = getWorkout();
                        if (
                          !session ||
                          session.id !== localSessionId ||
                          session.userId !== accountId
                        )
                          throw new Error("workout-changed");
                        const promotionGeneration = generation.current;
                        await lobby.workout!.promote(session);
                        if (promotionGeneration !== generation.current) return;
                        const plan = lobby.workout!.getPlan(
                          accountId,
                          session.id,
                        );
                        if (plan && lobby.shared) {
                          lobby.shared.setOwnPlan(plan);
                          await lobby.shared.publishOwnActivity();
                          if (snapshot.role === "host")
                            await lobby.shared.publishPlan(plan);
                        }
                        setStartFailed(false);
                      })
                  : undefined
              }
              onAudienceChange={(value) => {
                setFriendsSelected(false);
                if (value === "open") setConnection("local");
                setAudience(value);
              }}
              onBrowse={() => {
                generation.current++;
                browsingIntent.current = true;
                setHostTried(null);
                setScanning(false);
                invoke(() => lobby.browse());
              }}
              onSelectDiscovered={(sessionId) =>
                invoke(() => lobby.selectDiscovered(sessionId))
              }
              onUseInvitation={() => {
                browsingIntent.current = false;
                setScreen("join");
                setHostTried(null);
                if (snapshot.phase !== "idle") invoke(() => lobby.cancel());
              }}
              onCodeChange={setCode}
              onHost={() => {
                if (
                  connection === "local" ||
                  (!friendsSelected && audience === "open")
                ) {
                  void startLocalWorkout(
                    friendsSelected ? "friends" : audience,
                  );
                  return;
                }
                invoke(async () => {
                  const scope = generation.current;
                  if (!cloud || !getWorkout || getWorkout()?.together)
                    throw new Error("workout-changed");
                  await lobby.cancel();
                  if (scope !== generation.current) return;
                  setHostOnline(friendsSelected ? "friends" : "private");
                  setRemote(true);
                });
              }}
              onSelect={() =>
                invoke(() =>
                  lobby.selectInvite(invitationPayload(code, "local")),
                )
              }
              onJoin={() => {
                browsingIntent.current = false;
                invoke(() => lobby.join());
              }}
              onScan={scan}
              onCopy={() =>
                invoke(async () => {
                  await Clipboard.setStringAsync(
                    togetherInvitationLink({
                      connection: "local",
                      invitation: snapshot.invitation!,
                      transport: snapshot.transport ?? "lan",
                    }),
                  );
                })
              }
              onReconnect={() => invoke(() => lobby.reconnect())}
              onCancel={close}
              onApprove={(peerId) => invoke(() => lobby.approve(peerId))}
              onDecline={(peerId) => invoke(() => lobby.decline(peerId))}
              onShareDiagnostics={shareDiagnostics}
              qr={
                snapshot.invitation ? (
                  <View backgroundColor={pick("white", color.$surface)}>
                    <TogetherInvitationQr
                      value={togetherInvitationLink({
                        connection: "local",
                        invitation: snapshot.invitation,
                        transport: snapshot.transport ?? "lan",
                      })}
                    />
                  </View>
                ) : undefined
              }
              scanner={
                scanning ? (
                  <TogetherScannerPresenter
                    onCancel={() => {
                      generation.current++;
                      setScanning(false);
                    }}
                    camera={
                      <CameraView
                        testID="together-qr-camera"
                        style={{ flex: 1, width: "100%" }}
                        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                        onBarcodeScanned={({ data }) => {
                          if (scanned.current) return;
                          scanned.current = true;
                          setScanning(false);
                          setCode(data);
                          invoke(() =>
                            lobby.selectInvite(
                              invitationPayload(data, "local"),
                            ),
                          );
                        }}
                      />
                    }
                  />
                ) : undefined
              }
            />
          </>
        )}
      </BottomSheet>
    </>
  );
}
