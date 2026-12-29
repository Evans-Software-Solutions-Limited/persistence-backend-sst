import {
  rememberEmptyRows,
  sharesEmptyRows,
} from "@/ui/state/togetherEmptyRowsSeen";
import type { WeightUnit } from "@/shared/utils";
import { togetherInvitationLink } from "@/adapters/together/invitationLink";
import { AppState, Share, Platform } from "react-native";
import { TogetherInvitationQr } from "@/ui/presenters/TogetherInvitationQr";
import { TOGETHER_INVITE_QR } from "@/ui/presenters/TogetherInvitePresenter";
import {
  TogetherOnlineSheetPresenter,
  togetherOnlineSheetTitle,
  togetherStartFailedCopy,
  SESSION_ENDED_CODES,
  type TogetherOnlineSheetMode,
} from "@/ui/presenters/TogetherOnlineSheetPresenter";
import { reportTogetherFailure } from "@/diagnostics/together/togetherReport";
import {
  TogetherWorkoutRow,
  togetherMemberTone,
} from "@/ui/presenters/TogetherWorkoutRow";
import { TogetherJoinRequestBar } from "@/ui/presenters/TogetherJoinRequestBar";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { View, Text } from "@tamagui/core";
import * as Clipboard from "expo-clipboard";
import { BottomSheet, Btn, showPopUp } from "@/ui/components/foundation";
import type {
  TogetherCloudPort,
  TogetherCloudState,
} from "@/domain/ports/togetherCloud.port";
import type { WorkoutSession } from "@/domain/models/session";
import type {
  TogetherSharedSnapshot,
  TogetherPreviousRow,
} from "@/domain/ports/togetherShared.port";
import { togetherCloudErrorCopy } from "@/ui/presenters/TogetherCloudPresenter";
import { useTogetherSettings } from "@/state/together-settings";
import { TOGETHER_NEARBY_ENABLED } from "@/domain/models/togetherNearby";
import { TogetherSharingPresenter } from "@/ui/presenters/TogetherSharingPresenter";
import {
  TogetherPartnerPresenter,
  togetherPartnerAccess,
} from "@/ui/presenters/TogetherPartnerPresenter";
import { useTogetherPartnerOutbox } from "@/ui/hooks/useTogetherPartnerOutbox";
import { useTogetherSharing } from "@/ui/hooks/useTogetherSharing";
import {
  cloudSharingBase,
  cloudSharingWrites,
  sharingPeople,
} from "@/ui/presenters/togetherSharing";
import type { OwnPerson } from "@/ui/hooks/useOwnPerson";
import { useTogetherToast } from "@/ui/hooks/useTogetherToast";
import { rememberCloudRoster } from "@/ui/state/togetherRosterSeen";
import {
  endedCopy,
  leaveFailedCopy,
  TogetherLeaveSheet,
  hostEndedCopy,
  leftCopy,
  loggedSets,
  unsentFor,
} from "@/ui/presenters/TogetherLeaveSheet";
import { TogetherToast } from "@/ui/presenters/TogetherToast";
import { useT } from "@/ui/hooks/useT";
import { t } from "@persistence/i18n";
export function cloudSharedView(
  state: TogetherCloudState,
  accountId: string,
): TogetherSharedSnapshot {
  const s = state.snapshot;
  const visible = state.phase === "active" && s?.sharingActive;
  const grants: TogetherSharedSnapshot["grants"][number][] = [];
  for (const p of s?.participants ?? []) {
    if (p.userId === accountId) {
      for (const target of s?.participants ?? [])
        if (target.userId !== accountId)
          grants.push({
            ownerId: accountId,
            recipientId: target.userId,
            version: p.ownRevision,
            consent: {
              numbers:
                p.numbersConsent?.recipientIds.includes(target.userId) ?? false,
              prev:
                p.previousConsent?.recipientIds.includes(target.userId) ??
                false,
              logging: p.allowPartnerLogging,
            },
          });
    } else if (visible)
      grants.push({
        ownerId: p.userId,
        recipientId: accountId,
        // Moves only when the partner changes fill-in, not on every set they
        // (or we) log, so it marks a permission change (PER-60).
        version: p.delegationGeneration,
        consent: {
          numbers: p.numbersAvailable,
          prev: p.previousValuesAvailable,
          logging: p.allowPartnerLogging,
        },
      });
  }
  const previous: Record<string, TogetherPreviousRow[]> = {};
  if (visible)
    for (const [owner, cache] of Object.entries(state.previous)) {
      if (
        !s?.participants.find((p) => p.userId === owner)
          ?.previousValuesAvailable
      )
        continue;
      previous[owner] = cache.values.flatMap((row) =>
        typeof row.exerciseId === "string" &&
        typeof row.setNumber === "number" &&
        typeof row.reps === "number" &&
        typeof row.weightKg === "number" &&
        typeof row.recordedAt === "string"
          ? [
              {
                exerciseId: row.exerciseId,
                setNumber: row.setNumber,
                reps: row.reps,
                weightKg: row.weightKg,
                recordedAt: Date.parse(row.recordedAt),
              },
            ]
          : [],
      );
    }
  return {
    plan: s?.plan ?? null,
    planHash: null,
    profiles: Object.fromEntries(
      (s?.participants ?? []).map((p) => [
        p.userId,
        p.displayName ?? t("together:partner"),
      ]),
    ),
    athletePlans:
      visible && s
        ? Object.fromEntries(s.participants.map((p) => [p.userId, s.plan]))
        : {},
    progress: visible
      ? (s?.participants ?? [])
          .filter((p) => p.userId !== accountId)
          .map((p) => ({
            userId: p.userId,
            revision: p.ownRevision,
            exercises: p.progress ?? [],
          }))
      : [],
    grants,
    previous,
    closures:
      s && !s.sharingActive ? [{ userId: accountId, mode: "leave" }] : [],
    delegated: [],
    deliveries: [],
    athletes: visible
      ? (s?.participants ?? [])
          .filter(
            (p) => p.userId !== accountId && p.numbersAvailable && p.execution,
          )
          .map((p) => ({
            userId: p.userId,
            revision: p.ownRevision,
            restEndsAt: p.execution!.restEndsAt ?? null,
            exercises: Object.fromEntries(
              p.execution!.exercises.map((e) => [
                e.planExerciseId,
                {
                  exerciseId:
                    e.substituteExerciseId ??
                    s!.plan.exercises.find(
                      (ex) => ex.planExerciseId === e.planExerciseId,
                    )!.exerciseId,
                  skipped: e.skipped,
                  sets: e.sets,
                },
              ]),
            ),
          }))
      : [],
  };
}
/**
 * The `expiresAt` sent with Who can join when the server doesn't say when the
 * session ends. Current servers send `endsAt` and list the session until the
 * deadline sent. Older ones wrote it over the session's own lifetime (so 15
 * minutes ended the session) and rejected anything past their clock plus 4
 * hours or before it: two hours keeps a session at least that long there and
 * tolerates a phone clock up to two hours off either way (PER-60).
 */
const VISIBLE_FOR = 2 * 3600_000;
/** Delays before each quiet attempt to show a new session to partners. */
export const PARTNERS_RETRIES = [0, 5_000, 15_000, 30_000, 60_000] as const;

export function TogetherCloudContainer(p: {
  cloud: TogetherCloudPort;
  /** Host online straight away: "friends" also publishes visibility to training partners. */
  initialHost?: "friends" | "private";
  accountId: string;
  workoutName: string;
  /** This athlete, for their own avatar. */
  own?: OwnPerson;
  getWorkout: () => WorkoutSession | null;
  onLocal(): void;
  onRestorePersonal?(draft: WorkoutSession): void;
  onDiscardWorkout?(): void;
  /** `partnerView` is set while a partner's avatar is selected on the strip. */
  children?: (row: ReactNode, partnerView?: ReactNode) => ReactNode;
  /** The athlete's weight-display preference for partner sets (PER-98). */
  weightUnit?: WeightUnit;
}) {
  const t = useT();
  const rawState = useSyncExternalStore(
    (l) => p.cloud.subscribe(l),
    () => p.cloud.getSnapshot(),
  );
  const state: TogetherCloudState =
    rawState.snapshot &&
    !rawState.snapshot.participants.some((x) => x.userId === p.accountId)
      ? {
          phase: "unavailable",
          requests: [],
          previous: {},
          pendingCount: 0,
          error: t("together:cloud.accountChanged"),
        }
      : rawState;
  const [visible, setVisible] = useState(false),
    [busy, setBusy] = useState(false),
    [viewing, setViewing] = useState<string | null>(null);
  /** The session itself could not be created: the one error the sheet shows. */
  const [startFailed, setStartFailed] = useState(false);
  /** The code that start failed with, for its line (PER-248). */
  const [startFailedCode, setStartFailedCode] = useState<string>();
  /** Canvas row 3: the strip's Leave or End sheet. */
  const [leaveOpen, setLeaveOpen] = useState(false);
  /** Canvas row 4: the strip's settings cog. */
  const [sharingOpen, setSharingOpen] = useState(false);
  // Who can join: a change still in the outbox (persisted, so it survives a
  // minimise or restart), else what the server reports. A change the server
  // drops later leaves nothing behind. Unknown (an older server) shows no
  // choice rather than claiming Private.
  const shownAudience = state.pendingVisibility ?? state.snapshot?.audience;
  const hostAudience =
    shownAudience === "friends"
      ? "friends"
      : shownAudience === "private"
        ? "invite-only"
        : undefined;
  /**
   * Sends who can join; offline, it stays queued and still shows. Reads the
   * controller's current snapshot, not this render's: the start-as-Partners
   * effect calls this from its first render, before `endsAt` arrived.
   */
  const sendVisibility = (value: "invite-only" | "friends") =>
    p.cloud.visibility(
      value === "friends" ? "friends" : "private",
      p.cloud.getSnapshot().snapshot?.endsAt ??
        new Date(Date.now() + VISIBLE_FOR).toISOString(),
    );
  const [toast, showToast] = useTogetherToast();
  const [invitation, setInvitation] = useState<{
    tokenId: string;
    token: string;
    expiresAt: string;
    members: string;
  } | null>(null);
  const generation = useRef(0),
    locked = useRef(false);
  useEffect(() => {
    const lifetime = generation;
    generation.current++;
    locked.current = false;
    setBusy(false);
    setStartFailed(false);
    setStartFailedCode(undefined);
    setInvitation(null);
    setViewing(null);
    setLeaveOpen(false);
    setSharingOpen(false);
    return () => {
      lifetime.current++;
    };
  }, [p.accountId, p.cloud]);
  const identity = useRef({ accountId: p.accountId, cloud: p.cloud });
  identity.current = { accountId: p.accountId, cloud: p.cloud };
  const isCurrent = () =>
    identity.current.accountId === p.accountId &&
    identity.current.cloud === p.cloud;
  const personalDraft = () => {
    const draft = p.getWorkout();
    // A workout still carrying a dead attempt's marker is handed to the
    // controller, which alone decides whether it may be hosted again.
    if (
      !isCurrent() ||
      !draft ||
      draft.userId !== p.accountId ||
      (draft.together && p.cloud.hasLiveAttempt(p.accountId))
    )
      throw new Error("workout-changed");
    return draft;
  };
  const run = (
    action: () => Promise<unknown>,
    onError: (error: unknown) => void = () =>
      showToast(t("together:cloud.actionFailed")),
  ) => {
    if (!isCurrent() || locked.current) return;
    const scope = generation.current;
    locked.current = true;
    setBusy(true);
    void Promise.resolve()
      .then(() => (scope === generation.current ? action() : undefined))
      .catch((error: unknown) => {
        if (scope === generation.current) onError(error);
      })
      .finally(() => {
        if (scope === generation.current) {
          locked.current = false;
          setBusy(false);
        }
      });
  };
  // Sharing switches must move on tap. They bypass `run`, which locks the sheet
  // for the round trip and drops further taps: the controller publishes the
  // pending intent immediately and only a definitive server rejection reverts
  // it, which is the one case the athlete needs telling about (PER-60).
  const fire = (action: () => Promise<unknown>) => {
    if (!isCurrent()) return;
    const scope = generation.current;
    void action().catch(() => {
      if (scope === generation.current)
        showToast(t("together:cloud.sharingFailed"));
    });
  };
  const invitationMembers = (snapshot: TogetherCloudState["snapshot"]) =>
    (snapshot?.participants.map((member) => member.userId).sort() ?? []).join(
      ",",
    );
  const currentMembers = invitationMembers(state.snapshot);
  useEffect(() => {
    if (!invitation) return;
    if (invitation.members !== currentMembers) {
      setInvitation(null);
      return;
    }
    const remaining = Date.parse(invitation.expiresAt) - Date.now();
    const timer = setTimeout(() => setInvitation(null), Math.max(0, remaining));
    return () => clearTimeout(timer);
  }, [invitation, currentMembers]);
  const installInvitation = (
    result: Awaited<ReturnType<TogetherCloudPort["invite"]>>,
  ) => {
    if (
      !Number.isFinite(Date.parse(result.expiresAt)) ||
      Date.parse(result.expiresAt) <= Date.now()
    )
      throw new Error("invitation-expired");
    setInvitation({
      ...result,
      members: invitationMembers(p.cloud.getSnapshot().snapshot),
    });
  };
  const liveInvitation = () => {
    if (
      !invitation ||
      Date.parse(invitation.expiresAt) <= Date.now() ||
      invitation.members !== invitationMembers(p.cloud.getSnapshot().snapshot)
    ) {
      setInvitation(null);
      throw new Error("invitation-expired");
    }
    return togetherInvitationLink({
      connection: "online",
      invitation: invitation.token,
    });
  };
  const prepareInvitation = async () => {
    const scope = generation.current;
    const hosted = p.cloud.getSnapshot();
    if (hosted.phase !== "active" || hosted.snapshot?.hostId !== p.accountId)
      return;
    const result = await p.cloud.invite();
    if (scope !== generation.current || !isCurrent()) return;
    const current = p.cloud.getSnapshot();
    if (
      current.phase !== "active" ||
      current.snapshot?.sessionId !== hosted.snapshot.sessionId
    )
      return;
    installInvitation(result);
  };
  const initialHostConsumed = useRef(false);
  /**
   * Bumped when hosting is abandoned (Cancel, the app going to the
   * background, unmount). Unlike `generation`, swiping the sheet away does
   * not bump it: the session still starts and partners still see it.
   */
  const hostAbandoned = useRef(0);
  useEffect(
    () => () => {
      hostAbandoned.current++;
    },
    [],
  );
  useEffect(() => {
    const listener = AppState.addEventListener("change", (status) => {
      if (status === "background") {
        hostAbandoned.current++;
        initialHostConsumed.current = true;
        generation.current++;
        locked.current = false;
        setBusy(false);
      }
    });
    return () => listener.remove();
  }, []);
  /**
   * Makes a hosted session visible to training partners without a word to
   * the athlete: a refusal is retried quietly a few times in the background
   * (Brad, build 40). Stops when the session or the account changes.
   */
  const partnersTimer = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  // False once the host picks another audience: a pending retry must never
  // queue "friends" behind the host's own later choice.
  const partnersWanted = useRef(false);
  useEffect(() => () => clearTimeout(partnersTimer.current), []);
  const showToPartners = (sessionId: string, attempt = 0) => {
    clearTimeout(partnersTimer.current);
    if (attempt === 0) partnersWanted.current = true;
    if (!partnersWanted.current) return;
    void sendVisibility("friends").catch(() => {
      if (attempt >= PARTNERS_RETRIES.length - 1) return;
      partnersTimer.current = setTimeout(
        () => {
          const now = p.cloud.getSnapshot();
          if (
            isCurrent() &&
            partnersWanted.current &&
            now.snapshot?.sessionId === sessionId &&
            now.snapshot.sharingActive
          )
            showToPartners(sessionId, attempt + 1);
        },
        PARTNERS_RETRIES[attempt + 1],
      );
    });
  };
  /**
   * Every Online start that fails reaches Sentry (PER-248), not only the
   * lobby's: the server code, never personal data. The athlete sees a line
   * written for the code when there is one, else the generic line.
   */
  const reportStartFailure = (code: string) => {
    setStartFailedCode(code);
    reportTogetherFailure({
      mode: "online",
      stage: "host",
      code,
      copy: togetherStartFailedCopy(code) ? "specific" : "fallback",
    });
  };
  /**
   * Start (or Try again): host the workout, then make it visible to partners
   * in the background and fetch the QR. Only a session that could not be
   * created is reported.
   */
  const startHosting = (audience: "friends" | "private") =>
    run(
      async () => {
        const scope = generation.current;
        const abandoned = hostAbandoned.current;
        setStartFailed(false);
        setStartFailedCode(undefined);
        // A live earlier attempt is retried, never hosted a second time. A
        // dead one (discarded, finished, refused for good with nothing
        // pending, or a session the server reports ended) is hosted afresh:
        // retrying it sends nothing (PER-248, PER-250).
        if (await p.cloud.checkLiveAttempt(p.accountId)) await p.cloud.retry();
        else await p.cloud.hostWorkout(personalDraft());
        if (!isCurrent()) return;
        const hosted = p.cloud.getSnapshot();
        if (
          hosted.phase !== "active" ||
          hosted.snapshot?.hostId !== p.accountId
        ) {
          reportStartFailure(hosted.error ?? `phase-${hosted.phase}`);
          if (scope === generation.current) setStartFailed(true);
          return;
        }
        // Partners seeing the session belongs to the session, not the sheet:
        // it still happens when the Starting sheet was swiped away.
        if (audience === "friends" && abandoned === hostAbandoned.current)
          showToPartners(hosted.snapshot.sessionId);
        if (scope !== generation.current) return;
        await prepareInvitation().catch(() => {
          /* The sheet offers Show QR code; the session code still works. */
        });
      },
      (error) => {
        reportStartFailure(
          error instanceof Error && error.message ? error.message : "unknown",
        );
        setStartFailed(true);
      },
    );
  useEffect(() => {
    if (!p.initialHost || initialHostConsumed.current) return;
    initialHostConsumed.current = true;
    setVisible(true);
    // A recovered Together checkpoint keeps its existing authority while
    // its session lasts; once the server reports it ended, Start hosts the
    // same workout afresh (PER-250). Another transport's is never hosted.
    const marker = p.getWorkout()?.together;
    const audience = p.initialHost;
    if (marker && marker.transport !== "cloud") return;
    if (marker && p.cloud.hasLiveAttempt(p.accountId)) {
      void p.cloud
        .checkLiveAttempt(p.accountId)
        .then((live) => {
          if (!live && isCurrent()) startHosting(audience);
        })
        .catch(() => {});
      return;
    }
    startHosting(audience);
    // Consume an explicit account-bound detail-page action once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.initialHost]);
  const current = p.getWorkout();
  const resumeId =
    current?.userId === p.accountId && current.together?.transport === "cloud"
      ? current.together.sessionId
      : undefined;
  const attachedId = state.snapshot?.sessionId;
  useEffect(() => {
    if (!resumeId || attachedId) return;
    // Reconnecting is automatic (the controller keeps polling); the strip
    // and the sheet say "Reconnecting" and nothing more.
    void p.cloud.retry().catch(() => {});
  }, [resumeId, attachedId, p.cloud]);
  const shared = cloudSharedView(state, p.accountId);
  rememberEmptyRows(state.snapshot?.sessionId, shared);
  const partner = (id: string) =>
    state.snapshot?.participants.find((x) => x.userId === id);
  // Who is still training here, for the strip and partner tabs (PER-60): a
  // partner who finished their own workout has left the session, even when an
  // older app kept their seat. The sharing sheet still lists them as finished.
  const present = (state.snapshot?.participants ?? []).filter(
    (x) => x.userId === p.accountId || x.status === "active",
  );
  const viewingPresent = viewing
    ? present.some((x) => x.userId === viewing)
    : true;
  useEffect(() => {
    if (!viewingPresent) setViewing(null);
  }, [viewingPresent]);
  // Fill-in for partners outlives their view (see useTogetherPartnerOutbox).
  const partnerOutbox = useTogetherPartnerOutbox({
    snapshot: shared,
    accountId: p.accountId,
    sessionId: state.snapshot?.sessionId,
    canLog: (id) => !!partner(id)?.allowPartnerLogging,
    send: async (id, operation, observedRevision) => {
      const owner = partner(id);
      if (
        !isCurrent() ||
        !owner ||
        !owner.numbersAvailable ||
        !owner.allowPartnerLogging
      )
        throw new Error("permission-changed");
      await p.cloud.command({
        target: { kind: "execution", athleteId: id },
        expectedVersion: observedRevision,
        delegationGeneration: owner.delegationGeneration,
        operation,
      });
    },
  });
  const own = state.snapshot?.participants.find(
    (x) => x.userId === p.accountId,
  );
  const confirmRemoval = (id: string) => {
    const dialogGeneration = generation.current;
    showPopUp(
      t("together:removePerson.title"),
      t("together:removePerson.body"),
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
              run(() => p.cloud.remove(id));
          },
        },
      ],
    );
  };
  // Canvas row 4: the cog's three switches, for everyone else in the session.
  // `own` already carries pending intent, so a switch holds through the ack.
  const people = sharingPeople(
    state.snapshot?.participants ?? [],
    p.accountId,
    (id, seat) =>
      partner(id)?.displayName ??
      t("together:athlete.number", { number: seat + 1 }),
  );
  const sharing = useTogetherSharing(
    state.snapshot?.sharingActive && own
      ? {
          sessionId: state.snapshot.sessionId,
          people,
          base: cloudSharingBase(own, people),
          write: async (target, before) => {
            const w = cloudSharingWrites(own, people, target, before);
            await Promise.all([
              ...(w.numbers ? [p.cloud.numbersConsent(w.numbers)] : []),
              ...(w.previous ? [p.cloud.previousConsent(w.previous)] : []),
              ...(w.logging !== undefined
                ? [p.cloud.delegation(w.logging)]
                : []),
            ]);
          },
        }
      : null,
  );
  // The stored sharing defaults apply to each person who joins an Online session
  // (canvas row 4, PER-60): once per newcomer, and once to everyone already in
  // when this account has not logged or granted anything yet.
  const sharingDefaults = useTogetherSettings((s) => s.sharing);
  // The grants must come from this account's stored settings, not the shipped
  // ones the store holds before `rehydrate` has read storage.
  const settingsReady = useTogetherSettings(
    (s) => s.userId === p.accountId && s.hydrated,
  );
  const settingsOwner = useTogetherSettings((s) => s.userId);
  useEffect(() => {
    if (p.accountId && settingsOwner !== p.accountId)
      void useTogetherSettings.getState().rehydrate(p.accountId);
  }, [p.accountId, settingsOwner]);
  const defaultGranted = useRef<{
    session?: string;
    ids: Set<string>;
    logging: boolean;
  }>({ ids: new Set(), logging: false });
  const participantIds = (state.snapshot?.participants ?? [])
    .map((x) => x.userId)
    .join(",");
  useEffect(() => {
    const s = state.snapshot;
    if (state.phase !== "active" || !s || !own || !settingsReady) return;
    const g = defaultGranted.current;
    const firstSight = g.session !== s.sessionId;
    if (firstSight) {
      g.session = s.sessionId;
      g.ids = new Set();
      g.logging = false;
    }
    // A revoke leaves the list empty but bumps its version: that is a choice
    // this account has made, so a remount must not grant over it.
    const untouched =
      own.ownRevision === 0 &&
      !(own.numbersConsent?.version ?? 0) &&
      !(own.previousConsent?.version ?? 0) &&
      !(own.numbersConsent?.recipientIds.length ?? 0) &&
      !(own.previousConsent?.recipientIds.length ?? 0);
    const fresh = s.participants
      .map((x) => x.userId)
      .filter((id) => id !== p.accountId && !g.ids.has(id));
    for (const id of fresh) g.ids.add(id);
    // The server refuses a list naming anyone not still training, so the
    // grants only ever name partners who are (finished ones keep a seat).
    const training = new Set(
      s.participants.filter((x) => x.status === "active").map((x) => x.userId),
    );
    const grantTo = (firstSight && !untouched ? [] : fresh).filter((id) =>
      training.has(id),
    );
    const withNewcomers = (granted: readonly string[] = []) => [
      ...new Set([...granted.filter((id) => training.has(id)), ...grantTo]),
    ];
    if (grantTo.length) {
      if (sharingDefaults.numbers)
        fire(() =>
          p.cloud.numbersConsent(
            withNewcomers(own.numbersConsent?.recipientIds),
          ),
        );
      if (sharingDefaults.previous)
        fire(() =>
          p.cloud.previousConsent(
            withNewcomers(own.previousConsent?.recipientIds),
          ),
        );
    }
    if (
      sharingDefaults.logging &&
      !g.logging &&
      !own.allowPartnerLogging &&
      (!firstSight || untouched)
    ) {
      g.logging = true;
      fire(() => p.cloud.delegation(true));
    }
    // fire and own are per render; the roster string drives the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    state.phase,
    state.snapshot?.sessionId,
    participantIds,
    sharingDefaults,
    settingsReady,
  ]);
  const names = Object.fromEntries(
    (state.snapshot?.participants ?? []).flatMap((x) =>
      Object.entries(x.exerciseCatalog).map(([id, value]) => [id, value.name]),
    ),
  );
  /**
   * Admit or deny a join request. A decision the server refuses for good is
   * dropped from the outbox (it never holds back your own sets); say why, so
   * the request is not left looking like it is being let in (PER-60).
   */
  const decide = (requestId: string, decision: "approve" | "reject") =>
    run(async () => {
      try {
        await p.cloud.decide(requestId, decision);
      } catch (error) {
        const code = error instanceof Error ? error.message : "";
        const copy =
          code === "INVALID_SCHEMA"
            ? t("together:cloud.letInFailed")
            : togetherCloudErrorCopy(code);
        if (!copy || !isCurrent()) throw error;
        showToast(copy);
      }
    });
  const hosting = state.snapshot?.hostId === p.accountId;
  const members = present.length;
  const seats = state.snapshot?.participants.length ?? members;
  // Once sharing stops the snapshot lists only this athlete, so the host's
  // name is remembered from when it was live.
  const hostNameSeen = useRef<{ session?: string; name?: string }>({});
  // The summary's Trained together page needs the roster after it closes.
  if (state.snapshot?.sharingActive) rememberCloudRoster(state.snapshot);
  const hostParticipant = state.snapshot?.participants.find(
    (x) => x.userId === state.snapshot?.hostId,
  );
  if (state.snapshot && hostParticipant?.displayName)
    hostNameSeen.current = {
      session: state.snapshot.sessionId,
      name: hostParticipant.displayName,
    };
  const hostName =
    hostParticipant?.displayName ??
    (hostNameSeen.current.session === state.snapshot?.sessionId
      ? hostNameSeen.current.name
      : undefined);
  // Canvas row 3: after leaving, or once the host has ended it, this is an
  // ordinary solo workout with no Together chrome.
  const soloAgain =
    !!state.snapshot &&
    !state.snapshot.sharingActive &&
    state.snapshot.continuation === "solo";
  // A partner hears once when the host ends the session (it closes with
  // their own workout still running); leaving yourself says so on its own.
  const leftSession = useRef<string | null>(null);
  const liveSeen = useRef<{ session?: string; live: boolean }>({
    live: false,
  });
  useEffect(() => {
    const s = state.snapshot;
    if (!s) return;
    if (liveSeen.current.session !== s.sessionId) {
      liveSeen.current = { session: s.sessionId, live: s.sharingActive };
      return;
    }
    if (s.sharingActive) {
      liveSeen.current.live = true;
      return;
    }
    if (!liveSeen.current.live) return;
    liveSeen.current.live = false;
    if (
      s.state === "closed" &&
      s.continuation === "solo" &&
      s.hostId !== p.accountId &&
      leftSession.current !== s.sessionId
    )
      showToast(hostEndedCopy(hostName ?? t("together:leave.host")));
  });
  /** Leave (guest) or End (host): stop sharing and carry on solo. */
  const leave = () => {
    const s = state.snapshot;
    if (!s || !isCurrent()) return;
    const host = s.hostId === p.accountId;
    const logged = loggedSets(p.getWorkout());
    const name = hostName;
    setLeaveOpen(false);
    leftSession.current = s.sessionId;
    void (async () => {
      if (!p.cloud.stopSharing) throw new Error("stop-sharing-unavailable");
      await p.cloud.stopSharing();
      if (!isCurrent()) return;
      setViewing(null);
      showToast(host ? endedCopy() : leftCopy(name, logged));
    })().catch(() => {
      leftSession.current = null;
      if (isCurrent()) showToast(leaveFailedCopy());
    });
  };
  const status =
    state.phase === "reconnecting"
      ? {
          status: t("together:status.reconnecting"),
          tone: "warn" as const,
        }
      : state.snapshot && !state.snapshot.sharingActive
        ? {
            status: t("together:status.ended"),
            tone: "muted" as const,
          }
        : // "Waiting for people" only while a seat is free: a partner who
          // finished keeps their seat on the server (#522).
          members > 1 || seats >= 4
          ? {
              status: t("together:status.inSync", { number: members }),
              tone: "live" as const,
            }
          : {
              status: t("together:status.waiting", { number: seats }),
              tone: "muted" as const,
            };
  const requestBars =
    hosting && state.snapshot?.sharingActive
      ? state.requests.map((r) => (
          <TogetherJoinRequestBar
            key={r.requestId}
            name={r.displayName ?? t("together:someone")}
            avatarUrl={r.avatarUrl}
            busy={busy || (state.snapshot?.participants.length ?? 0) >= 4}
            onAdmit={() => decide(r.requestId, "approve")}
            onDeny={() => decide(r.requestId, "reject")}
          />
        ))
      : null;
  // The one Train together sheet (Brad, build 40): live session, waiting to
  // be let in, starting, or a start that failed. A session whose sharing has
  // ended has nothing to show.
  const sheetMode: TogetherOnlineSheetMode | null = state.snapshot
    ?.sharingActive
    ? hosting
      ? "host"
      : "guest"
    : state.phase === "pending-approval"
      ? "waiting"
      : state.snapshot
        ? null
        : startFailed || (!busy && state.phase === "unavailable")
          ? "start-failed"
          : "starting";
  /** Your own seat's avatar: this phone's profile, else what the session has. */
  const face = (x: (typeof present)[number]) =>
    x.userId === p.accountId
      ? {
          name: p.own?.name || x.displayName || "",
          avatarUrl: p.own?.avatarUrl ?? x.avatarUrl,
        }
      : { name: x.displayName ?? "", avatarUrl: x.avatarUrl };
  const sheetMembers = [...present]
    .sort(
      (a, b) =>
        Number(b.userId === p.accountId) - Number(a.userId === p.accountId),
    )
    .map((x) => ({
      id: x.userId,
      avatarUrl: face(x).avatarUrl,
      ...(x.userId === p.accountId ? { avatarName: face(x).name } : {}),
      name:
        x.userId === p.accountId
          ? t("together:you")
          : (x.displayName ??
            t("together:athlete.number", {
              number:
                (state.snapshot?.participants ?? present).findIndex(
                  (y) => y.userId === x.userId,
                ) + 1,
            })),
    }));
  const closeSheet = () => {
    generation.current++;
    locked.current = false;
    setBusy(false);
    setVisible(false);
  };
  const cancelSheet = () => {
    hostAbandoned.current++;
    if (state.canDetachDraft && p.onRestorePersonal) {
      const restore = p.onRestorePersonal;
      run(async () => {
        p.cloud.detachDraft(p.accountId, restore);
        p.onLocal();
      });
      return;
    }
    closeSheet();
    if (state.phase === "pending-approval") {
      run(async () => {
        await p.cloud.cancelJoin();
      });
      return;
    }
    p.cloud.cancel();
    // Back to the strip: leaving this container mounted with nothing in
    // flight would reopen on "Starting…" with no way out.
    p.onLocal();
  };
  // Your own avatar is the only way back, so a partner view never outlives
  // the strip (snapshot cleared) or the partner (they left the session).
  const partnerView =
    !soloAgain && viewing && viewingPresent ? (
      <TogetherPartnerPresenter
        sharesEmptyRows={sharesEmptyRows(state.snapshot?.sessionId, viewing)}
        key={viewing}
        weightUnit={p.weightUnit}
        snapshot={shared}
        ownerId={viewing}
        accountId={p.accountId}
        exerciseNames={names}
        tone={togetherMemberTone(
          state.snapshot?.participants ?? present,
          p.accountId,
          viewing,
        )}
        avatarUrl={partner(viewing)?.avatarUrl}
        editable={
          !!partner(viewing)?.allowPartnerLogging &&
          togetherPartnerAccess(shared, viewing, p.accountId).editable
        }
        outbox={partnerOutbox(viewing)}
      />
    ) : undefined;
  const row = soloAgain ? null : state.snapshot ? (
    <>
      <TogetherWorkoutRow
        members={present.map((x) => ({
          userId: x.userId,
          avatarUrl: face(x).avatarUrl,
          name:
            x.userId === p.accountId
              ? face(x).name
              : (x.displayName ??
                t("together:athlete.number", {
                  number:
                    (state.snapshot?.participants ?? present).findIndex(
                      (y) => y.userId === x.userId,
                    ) + 1,
                })),
        }))}
        toneMembers={state.snapshot.participants}
        selectedId={viewing ?? p.accountId}
        accountId={p.accountId}
        status={status.status}
        tone={status.tone}
        onSelect={(id) => {
          setViewing(id === p.accountId ? null : id);
          if (
            state.snapshot?.participants.find((x) => x.userId === id)
              ?.previousValuesAvailable
          )
            run(
              () => p.cloud.previous(id),
              () => {},
            );
        }}
        onInvite={
          hosting && state.snapshot.sharingActive
            ? () => {
                setVisible(true);
                if (!invitation) run(prepareInvitation, () => {});
              }
            : undefined
        }
        onSettings={() => setSharingOpen(true)}
        endLabel={hosting ? t("together:end") : t("together:leave.action")}
        onEnd={() => setLeaveOpen(true)}
      />
      {requestBars}
    </>
  ) : (
    <View
      minHeight={44}
      paddingHorizontal={16}
      flexDirection="row"
      alignItems="center"
    >
      <Text flex={1} color="$text2">
        {t("together:title")}
      </Text>
      <Btn size="sm" variant="soft" onPress={() => setVisible(true)}>
        {t("together:open")}
      </Btn>
    </View>
  );
  return (
    <>
      {p.children ? (
        p.children(row, partnerView)
      ) : (
        <>
          {row}
          {partnerView}
        </>
      )}
      <TogetherSharingPresenter
        visible={sharingOpen && !!state.snapshot?.sharingActive}
        state={sharing.state}
        onChange={sharing.change}
        removable={state.snapshot?.hostId === p.accountId ? people : undefined}
        audience={
          state.snapshot?.hostId === p.accountId
            ? {
                value: hostAudience,
                online: true,
                // Tapping the current value sends it again. Offline it stays
                // queued and shows; refused, the server's answer shows.
                onChange: (value) => {
                  if (value === "open") return;
                  // The host's choice wins over a quiet partners retry.
                  if (value !== "friends") {
                    partnersWanted.current = false;
                    clearTimeout(partnersTimer.current);
                  }
                  sendVisibility(value).catch(() => {});
                },
              }
            : undefined
        }
        onRemove={confirmRemoval}
        onDone={() => {
          setSharingOpen(false);
          sharing.dismiss();
        }}
      />
      <TogetherLeaveSheet
        visible={leaveOpen && !soloAgain && !!state.snapshot}
        role={hosting ? "host" : "guest"}
        hostName={hostName}
        others={present
          .filter((x) => x.userId !== p.accountId)
          .map(
            (x, i) =>
              x.displayName ?? t("together:athlete.number", { number: i + 1 }),
          )}
        loggedSets={loggedSets(p.getWorkout())}
        unsent={unsentFor(
          partnerOutbox.unsent(),
          (id) => partner(id)?.displayName ?? t("together:yourPartner"),
          present.map((x) => x.userId),
        )}
        onStay={() => setLeaveOpen(false)}
        onConfirm={leave}
      />
      <TogetherToast message={toast} />
      <BottomSheet
        visible={visible && sheetMode !== null}
        onClose={closeSheet}
        eyebrow={t("together:titleCaps")}
        title={togetherOnlineSheetTitle(
          sheetMode ?? "starting",
          state.snapshot?.plan.name ?? p.workoutName,
          hostName,
        )}
        height={sheetMode === "host" ? "tall" : "content"}
        contentPadding={{ top: 4, bottom: 28 }}
      >
        <TogetherOnlineSheetPresenter
          mode={sheetMode ?? "starting"}
          workoutName={state.snapshot?.plan.name ?? p.workoutName}
          hostName={hostName}
          members={sheetMembers}
          qr={
            invitation ? (
              <TogetherInvitationQr
                {...TOGETHER_INVITE_QR}
                value={togetherInvitationLink({
                  connection: "online",
                  invitation: invitation.token,
                })}
              />
            ) : undefined
          }
          code={state.snapshot?.code ?? undefined}
          reconnecting={state.phase === "reconnecting"}
          busy={busy}
          canRetry={
            !state.canDetachDraft &&
            !(SESSION_ENDED_CODES as readonly string[]).includes(
              startFailedCode ?? state.error ?? "",
            )
          }
          failedCopy={togetherStartFailedCopy(startFailedCode ?? state.error)}
          requests={requestBars}
          onShare={() =>
            run(() =>
              Share.share(
                Platform.OS === "ios"
                  ? { url: liveInvitation() }
                  : { message: liveInvitation() },
              ),
            )
          }
          onCopy={() => {
            const code = state.snapshot?.code;
            if (!code) return;
            void Clipboard.setStringAsync(code)
              .then(() => showToast(t("together:invite.copied")))
              .catch(() => {});
          }}
          onShowQr={() => run(prepareInvitation)}
          onEnd={() => {
            closeSheet();
            setLeaveOpen(true);
          }}
          onRetry={() => startHosting(p.initialHost ?? "friends")}
          onCancel={cancelSheet}
          onLocal={
            TOGETHER_NEARBY_ENABLED
              ? () => {
                  p.cloud.cancel();
                  p.onLocal();
                }
              : undefined
          }
        />
      </BottomSheet>
    </>
  );
}
