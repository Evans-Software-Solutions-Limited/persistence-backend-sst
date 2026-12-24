import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  canAskForHealth,
  offersLanguageStep,
} from "@/application/onboardingOffers";
import {
  DEFAULT_ATHLETE_ONBOARDING_INTENTS,
  ONBOARDING_PAGES,
  onboardingPagesFor,
  pageAfter,
  pageBefore,
  type CoachClientBand,
  type OnboardingAnalyticsEventName,
  type OnboardingIntentKey,
  type OnboardingPage,
  type OnboardingPath,
  type OnboardingState,
  type OnboardingUpdateInput,
} from "@/domain/models/onboarding";
import { useAdapters } from "@/ui/hooks/useAdapters";
import { useOnlineStatus } from "@/ui/hooks/useOnlineStatus";
import { useAuth } from "@/ui/hooks/useAuth";

function makeInitialState(userId: string): OnboardingState {
  return {
    userId,
    version: 1,
    currentPage: offersLanguageStep() ? "language" : "welcome",
    completedPages: [],
    skippedPages: [],
    status: "in_progress",
    path: "athlete",
    coachClientBand: null,
    coachTrainsSelf: null,
    intentKeys: [...DEFAULT_ATHLETE_ONBOARDING_INTENTS],
    completedAt: null,
    dismissedAt: null,
    updatedAt: new Date().toISOString(),
  };
}

/**
 * True when a failed read never reached the server — offline, a captive
 * portal, DNS, or our own timeout. `sst-api.adapter` maps every transport
 * failure to `network`/`timeout` and every answer the server actually gave to
 * some other code, so this cleanly separates "we could not ask" from "we
 * asked and it went wrong".
 */
function isUnreachableError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = (error as { code?: unknown }).code;
  return code === "network" || code === "timeout";
}

/**
 * A saved journey this app can open: a page it doesn't have, or a language step
 * with nothing to choose, opens on the welcome page.
 */
function openable(state: OnboardingState): OnboardingState {
  const { currentPage } = state;
  const opens =
    currentPage === "language"
      ? offersLanguageStep()
      : ONBOARDING_PAGES.includes(currentPage);
  return opens ? state : { ...state, currentPage: "welcome" };
}

function normalizeRemoteState(
  userId: string,
  remote: OnboardingState | null,
): OnboardingState | null {
  // A backend-created empty/default row represents "not started", not a user
  // choosing no capabilities. Preserve the product's Premium+ defaults.
  if (
    remote &&
    remote.status === "in_progress" &&
    remote.currentPage === "welcome" &&
    remote.path === null &&
    remote.intentKeys.length === 0 &&
    remote.completedPages.length === 0 &&
    remote.skippedPages.length === 0
  ) {
    return makeInitialState(userId);
  }
  return remote && openable(remote);
}

function withoutServerFields(state: OnboardingState): OnboardingUpdateInput {
  const { userId: _userId, updatedAt: _updatedAt, ...input } = state;
  return input;
}

export type OnboardingContextValue = {
  state: OnboardingState | null;
  /**
   * True only while there is no state to act on at all — not while a
   * background refresh is in flight. A cached offline mirror clears it.
   */
  isLoading: boolean;
  /**
   * Moves on from the health page when this phone has nothing to ask. Nobody
   * saw the step, so it is neither skipped nor counted.
   */
  passHealth: () => Promise<void>;
  /** This journey counts the health data step (PER-242). */
  hasHealthStep: boolean;
  loadError: unknown | null;
  retryLoad: () => void;
  goBack: () => Promise<OnboardingPage>;
  completePage: (page: OnboardingPage) => Promise<OnboardingPage | null>;
  skipPage: (page: OnboardingPage) => Promise<OnboardingPage | null>;
  dismissJourney: () => Promise<void>;
  completeJourney: () => Promise<void>;
  setPath: (
    path: OnboardingPath,
    band?: CoachClientBand | null,
    trainsSelf?: boolean | null,
  ) => Promise<void>;
  setIntentChoice: (
    group: "nutrition" | "training",
    intent: OnboardingIntentKey,
  ) => Promise<void>;
  track: (
    name: OnboardingAnalyticsEventName,
    properties?: Record<string, string | number | boolean | null>,
  ) => void;
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const { api, health, storage } = useAdapters();
  const { session } = useAuth();
  const userId = session?.userId ?? null;
  const userIdRef = useRef(userId);
  const identityRef = useRef({ userId, epoch: 0 });
  /**
   * True while the state on hand is a locally seeded guess rather than
   * anything the server has confirmed. Gates every outbound write.
   */
  const isProvisionalRef = useRef(false);
  /**
   * True once the user has actually ADVANCED a provisional journey.
   *
   * The distinction matters at reconcile time. An untouched seed is pure
   * guesswork and must lose to whatever the server says, or its defaults
   * would overwrite a real in-progress row. A journey the user walked offline
   * is their genuine, most recent intent and has to survive the reconnect —
   * without this, four pages of work were discarded by the very retry that
   * was added to recover from being offline.
   */
  const hasProvisionalEditsRef = useRef(false);
  if (identityRef.current.userId !== userId) {
    identityRef.current = {
      userId,
      epoch: identityRef.current.epoch + 1,
    };
    // Cleared here, not only on sign-out: `useAuth` can hand us B directly
    // from A with no intervening null (a confirmation or recovery deep link
    // for a second account). Left set, A's provisional flag would swallow B's
    // first write.
    isProvisionalRef.current = false;
    hasProvisionalEditsRef.current = false;
  }
  userIdRef.current = userId;
  const [state, setState] = useState<OnboardingState | null>(null);
  const stateRef = useRef<OnboardingState | null>(null);
  const [loadFailure, setLoadFailure] = useState<{
    userId: string;
    error: unknown;
  } | null>(null);
  const [loadRevision, setLoadRevision] = useState(0);
  const writeQueueRef = useRef<Promise<void>>(Promise.resolve());
  const revisionRef = useRef(0);

  const enqueueUpdate = useCallback(
    (input: OnboardingUpdateInput, requestUserId: string, epoch: number) => {
      const request = writeQueueRef.current.then(() => {
        if (
          userIdRef.current !== requestUserId ||
          identityRef.current.epoch !== epoch
        ) {
          return null;
        }
        return api.updateOnboarding(input);
      });
      // A rejected request must not poison later writes. The API normally
      // returns Result failures, but keeping the queue recoverable also covers
      // an unexpected adapter throw.
      writeQueueRef.current = request.then(
        () => undefined,
        () => undefined,
      );
      return request;
    },
    [api],
  );

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    let active = true;
    if (!userId) {
      isProvisionalRef.current = false;
      setState(null);
      setLoadFailure(null);
      return () => {
        active = false;
      };
    }

    setLoadFailure(null);
    const readCached = () => {
      const state = storage.getCachedOnboarding(userId);
      return state && openable(state);
    };
    const cached = readCached();
    if (cached) setState(cached);

    void (async () => {
      const remote = await api.getOnboarding();
      if (!active) return;
      if (!remote.ok) {
        // A failed read is not evidence that onboarding has never started, so
        // a user-scoped offline mirror always wins when we have one.
        //
        // With no mirror we have to choose, and the two failures are not the
        // same thing. If the request never reached the server, the journey is
        // still completable entirely on-device, so seed it locally rather than
        // wall the account off behind an error — every page but the plan
        // picker works offline, and that one degrades (Brad's call,
        // 2026-09-07). The seed is deliberately NOT written to the mirror: it
        // is a guess about an account we could not read, and it must never
        // later outrank the server's own record of it.
        //
        // A server that answered with an error is different. That IS evidence
        // the account read is broken, and replaying onboarding over real
        // progress could clobber it — so keep the error wall for that.
        //
        // ⚠ `cached` was read BEFORE the await and must not be used here.
        // `isLoading` now clears as soon as there is anything to route on, so
        // the journey page is interactive while this read is in flight — and
        // the reconnect retry fires exactly that read mid-journey. Writing the
        // pre-await snapshot back would roll live progress backwards, and the
        // next `persist` would then mirror and upload the rollback.
        const liveState =
          stateRef.current?.userId === userId ? stateRef.current : null;
        if (!isProvisionalRef.current) {
          const localNow = liveState ?? readCached();
          if (localNow) {
            setState(localNow);
            setLoadFailure({ userId, error: remote.error });
            return;
          }
        }
        // No mirror and the server was never reached: seed a journey so the
        // user is not walled off, but treat it as PROVISIONAL. It is a guess
        // about an account we could not read, so for as long as it stands it
        // lives in memory only — `persist` neither mirrors it nor uploads it
        // (see `isProvisionalRef`). Without that, the first Continue would
        // PUT the seed's defaults over whatever real in-progress row the
        // server holds, and `onboardingStateRepository.put` would accept it:
        // its guard only protects a terminal row, not an in-progress one.
        //
        // A RETRY that fails again must not re-seed over work already done on
        // a provisional journey. `useOnlineStatus` flips the moment NetInfo
        // reports a connection, which routinely precedes real reachability
        // (captive portal, weak cell, lift doors), so the auto-retry firing
        // into another failure is the common case, not the rare one — and the
        // in-memory journey is the only copy of itself. Re-seeding it also
        // used to leave `hasProvisionalEditsRef` set, which then promoted a
        // FRESH seed to the local candidate on the next success and PUT its
        // defaults over the server's real row. Keep the journey, or clear the
        // flag with it; never one without the other.
        //
        // Only an UNREACHABLE error keeps it. A 5xx is contact with the
        // server, so the account row it holds may carry real progress that
        // this local guess must not outrank — and a kept journey IS promoted
        // to the local candidate on the next successful read, where a newer
        // `updatedAt` would win the merge and then PUT over that row. So a
        // reconnect answered by a 503 does drop pages walked on a provisional
        // journey. That is a deliberate choice between two losses, taken in
        // favour of the account's real data; revisit it only with a way to
        // merge rather than pick.
        const unreachable = isUnreachableError(remote.error);
        const keepProvisional =
          unreachable && hasProvisionalEditsRef.current && liveState !== null;
        isProvisionalRef.current = unreachable;
        if (!keepProvisional) {
          hasProvisionalEditsRef.current = false;
          setState(unreachable ? makeInitialState(userId) : null);
        }
        setLoadFailure({ userId, error: remote.error });
        return;
      }
      // Work done on a provisional journey is real work, and it is the only
      // copy of itself — it was deliberately never mirrored. Promote it to
      // the local candidate so the merge below can weigh it, otherwise the
      // reconnect read discards every page the user completed offline and
      // writes the reset over it. An UNTOUCHED seed is not promoted: it is
      // guesswork, and letting its defaults compete would put back the
      // clobber that keeping it out of the mirror was protecting against.
      //
      // Same rule as the failure branch: re-derive AFTER the await. The
      // pre-await `cached` snapshot is stale the moment the user advances a
      // page during the read, and taking it would overwrite both the mirror
      // and the server with the older state.
      const liveState =
        stateRef.current?.userId === userId ? stateRef.current : null;
      const local = isProvisionalRef.current
        ? hasProvisionalEditsRef.current
          ? liveState
          : null
        : (liveState ?? readCached());
      // A real answer supersedes any provisional seed, so local writes may
      // reach the mirror and the server again from here.
      isProvisionalRef.current = false;
      hasProvisionalEditsRef.current = false;
      const serverState = normalizeRemoteState(userId, remote.value);
      // A journey the server considers finished cannot be un-finished by a
      // local one that is merely newer. Without this, an offline seed (or an
      // offline replay) carrying a fresh `updatedAt` would outrank a genuine
      // `completed` and march the user back through setup on reconnect.
      const serverIsTerminal =
        serverState !== null && serverState.status !== "in_progress";
      const next =
        serverState &&
        (!local ||
          (serverIsTerminal && local.status === "in_progress") ||
          Date.parse(serverState.updatedAt) >= Date.parse(local.updatedAt))
          ? serverState
          : (local ?? makeInitialState(userId));
      setState(next);
      storage.cacheOnboarding(userId, next);

      // A newer local journey wins and is reconciled server-side. Terminal
      // server states cannot be reverted, so never upload over one.
      if (
        local &&
        (!serverState ||
          (serverState.status === "in_progress" &&
            Date.parse(local.updatedAt) > Date.parse(serverState.updatedAt)))
      ) {
        void enqueueUpdate(
          withoutServerFields(local),
          userId,
          identityRef.current.epoch,
        );
      }
    })();

    return () => {
      active = false;
    };
  }, [api, enqueueUpdate, loadRevision, storage, userId]);

  const retryLoad = useCallback(() => {
    setLoadRevision((revision) => revision + 1);
  }, []);

  /**
   * Self-heal on reconnect.
   *
   * A seeded journey suppresses the error wall (state is no longer null), so
   * `retryLoad`'s only caller is unreachable in exactly the case that needs it
   * most — and the load effect keys on nothing to do with connectivity. Left
   * alone, a user seeded in a lift would be marched through a journey they may
   * already have finished for the rest of the session. Retry the read the
   * moment the connection actually comes back.
   *
   * Keyed on the offline→online TRANSITION, not on `isOnline` itself, because
   * `useOnlineStatus` starts optimistically `true` and a bare truthy check
   * would re-fire the read immediately after every failure.
   */
  const isOnline = useOnlineStatus();
  const hasBeenOffline = useRef(false);
  useEffect(() => {
    if (!isOnline) {
      hasBeenOffline.current = true;
      return;
    }
    if (hasBeenOffline.current && loadFailure !== null) {
      hasBeenOffline.current = false;
      setLoadRevision((revision) => revision + 1);
    }
  }, [isOnline, loadFailure]);

  const persist = useCallback(
    async (derive: (current: OnboardingState) => OnboardingState) => {
      // A caller from before an account switch must not write to either account.
      if (!userId || userIdRef.current !== userId) return null;
      const requestUserId = userId;
      const requestEpoch = identityRef.current.epoch;
      const current =
        stateRef.current?.userId === requestUserId
          ? stateRef.current
          : makeInitialState(requestUserId);
      if (current.status !== "in_progress") return current;
      const optimistic = {
        ...derive(current),
        updatedAt: new Date().toISOString(),
      };
      const revision = ++revisionRef.current;
      stateRef.current = optimistic;
      setState(optimistic);
      // A provisional journey stays in memory. Mirroring it would let it
      // outrank the server's own record on the next launch, and uploading it
      // would overwrite a real in-progress row with the seed's defaults —
      // the server only refuses writes over a TERMINAL row. The journey is
      // still fully usable; it is just not evidence of anything yet, and a
      // successful read (retried on reconnect) clears the flag.
      if (isProvisionalRef.current) {
        hasProvisionalEditsRef.current = true;
        // A journey the user has FINISHED offline is durable, and the offline
        // plan picker tells them so ("saved on this device and will sync when
        // you reconnect"). Mirroring only the terminal state keeps that
        // promise across a cold start without reopening the clobber: a
        // terminal local state cannot un-finish anything, the reconcile
        // weighs it as the local candidate, and the upload guard still
        // refuses to write over a terminal server row.
        if (optimistic.status !== "in_progress") {
          storage.cacheOnboarding(userId, optimistic);
        }
        return optimistic;
      }
      storage.cacheOnboarding(userId, optimistic);
      const result = await enqueueUpdate(
        withoutServerFields(optimistic),
        requestUserId,
        requestEpoch,
      );
      if (
        result?.ok &&
        userIdRef.current === requestUserId &&
        identityRef.current.epoch === requestEpoch &&
        revisionRef.current === revision
      ) {
        stateRef.current = result.value;
        setState(result.value);
        storage.cacheOnboarding(userId, result.value);
        return result.value;
      }
      return optimistic;
    },
    [enqueueUpdate, storage, userId],
  );

  const track = useCallback(
    (
      name: OnboardingAnalyticsEventName,
      properties?: Record<string, string | number | boolean | null>,
    ) => {
      // The backend derives user identity from auth. Properties are restricted
      // to page/intent/tier metadata; never pass profile or health values.
      void api.trackAnalyticsEvent({ name, properties });
    },
    [api],
  );

  /**
   * Where Continue, Skip or Back leads from `page`; null past either end. The
   * phone is asked about health data only when that page is next, and each time,
   * because the answer changes once someone connects it. Otherwise the answer
   * comes at once, so quick taps still save in order.
   */
  const pageFrom = useCallback(
    (
      page: OnboardingPage,
      move: typeof pageAfter,
    ): OnboardingPage | null | Promise<OnboardingPage | null> => {
      const { epoch } = identityRef.current;
      const to = (askForHealth: boolean) =>
        move(
          page,
          onboardingPagesFor(stateRef.current?.path ?? null, {
            language: offersLanguageStep(),
            // Connect was used here. Android doesn't say when it was refused, so
            // the journey remembers it was asked.
            health:
              askForHealth &&
              !stateRef.current?.completedPages?.includes("health"),
          }),
        );
      const next = to(true);
      if (next !== "health") return next;
      return canAskForHealth(health).then((askForHealth) =>
        // Another account signed in meanwhile: this journey isn't theirs.
        identityRef.current.epoch === epoch ? to(askForHealth) : page,
      );
    },
    [health],
  );

  const completePage = useCallback(
    async (page: OnboardingPage) => {
      const found = pageFrom(page, pageAfter);
      const next = found instanceof Promise ? await found : found;
      if (next === page) return page;
      const saved = await persist((current) => ({
        ...current,
        currentPage: next ?? current.currentPage,
        completedPages: current.completedPages.includes(page)
          ? current.completedPages
          : [...current.completedPages, page],
      }));
      if (!saved) return page;
      track("onboarding_page_completed", { page });
      return next;
    },
    [pageFrom, persist, track],
  );

  const skipPage = useCallback(
    async (page: OnboardingPage) => {
      const found = pageFrom(page, pageAfter);
      const next = found instanceof Promise ? await found : found;
      if (next === page) return page;
      const saved = await persist((current) => ({
        ...current,
        currentPage: next ?? current.currentPage,
        skippedPages: current.skippedPages.includes(page)
          ? current.skippedPages
          : [...current.skippedPages, page],
      }));
      if (!saved) return page;
      track("onboarding_page_skipped", { page });
      return next;
    },
    [pageFrom, persist, track],
  );

  const passHealth = useCallback(async () => {
    if (stateRef.current?.currentPage !== "health") return;
    await persist((current) => ({ ...current, currentPage: "role" }));
  }, [persist]);

  const goBack = useCallback(async () => {
    const current = stateRef.current?.currentPage ?? "welcome";
    const found = pageFrom(current, pageBefore);
    const previous =
      (found instanceof Promise ? await found : found) ?? current;
    if (previous === current) return current;
    await persist((value) => ({ ...value, currentPage: previous }));
    return previous;
  }, [pageFrom, persist]);

  const dismissJourney = useCallback(async () => {
    await persist((current) => ({
      ...current,
      status: "dismissed",
      dismissedAt: new Date().toISOString(),
    }));
    track("onboarding_dismissed");
  }, [persist, track]);

  const completeJourney = useCallback(async () => {
    await persist((current) => ({
      ...current,
      status: "completed",
      completedAt: new Date().toISOString(),
    }));
    track("onboarding_completed");
  }, [persist, track]);

  const setPath = useCallback(
    async (
      path: OnboardingPath,
      band: CoachClientBand | null = null,
      trainsSelf: boolean | null = null,
    ) => {
      await persist((current) => ({
        ...current,
        path,
        coachClientBand: path === "coach" ? band : null,
        coachTrainsSelf: path === "coach" ? trainsSelf : null,
      }));
    },
    [persist],
  );

  const setIntentChoice = useCallback(
    async (group: "nutrition" | "training", intent: OnboardingIntentKey) => {
      const prefix = group === "nutrition" ? "nutrition_" : "training_";
      await persist((current) => ({
        ...current,
        intentKeys: [
          ...current.intentKeys.filter((key) => !key.startsWith(prefix)),
          intent,
        ],
      }));
      track("onboarding_intent_changed", { intentKey: intent });
    },
    [persist, track],
  );

  // Whether to count the health step. One already passed still counts, so the
  // numbers don't change part-way.
  const inJourney = state?.userId === userId && state.status === "in_progress";
  const [asksForHealth, setAsksForHealth] = useState(false);
  useEffect(() => {
    if (!inJourney) return;
    let current = true;
    void canAskForHealth(health).then((asks) => {
      if (current) setAsksForHealth(asks);
    });
    return () => {
      current = false;
    };
  }, [health, inJourney, userId]);

  const value = useMemo<OnboardingContextValue>(() => {
    // Never expose another account's cached state or load failure during the
    // passive-effect window after an auth identity changes.
    const visibleState = state?.userId === userId ? state : null;
    const visibleLoadError =
      loadFailure?.userId === userId ? loadFailure.error : null;
    return {
      state: visibleState,
      // "Nothing to route on yet" — deliberately NOT "a read is in flight".
      // A cached offline mirror is sufficient to decide where a signed-in
      // user belongs, so the background refresh must not hold the boot gate:
      // waiting on it bought nothing and cost an unbounded spinner offline.
      // A read failure is not pending either; AuthGate fails open on it.
      isLoading:
        userId !== null && visibleLoadError === null && visibleState === null,
      hasHealthStep:
        asksForHealth ||
        visibleState?.currentPage === "health" ||
        !!visibleState?.completedPages?.includes("health") ||
        !!visibleState?.skippedPages?.includes("health"),
      loadError: visibleLoadError,
      retryLoad,
      goBack,
      completePage,
      skipPage,
      passHealth,
      dismissJourney,
      completeJourney,
      setPath,
      setIntentChoice,
      track,
    };
  }, [
    state,
    asksForHealth,
    loadFailure,
    retryLoad,
    userId,
    goBack,
    completePage,
    skipPage,
    passHealth,
    dismissJourney,
    completeJourney,
    setPath,
    setIntentChoice,
    track,
  ]);

  return (
    <OnboardingContext.Provider value={value}>
      {children}
    </OnboardingContext.Provider>
  );
}

export function useOnboarding(): OnboardingContextValue {
  const context = useContext(OnboardingContext);
  if (!context)
    throw new Error("useOnboarding must be used within OnboardingProvider");
  return context;
}

export function useOptionalOnboarding(): OnboardingContextValue | null {
  return useContext(OnboardingContext);
}
