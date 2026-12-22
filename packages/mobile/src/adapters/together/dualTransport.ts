import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../modules/together-lan";
import { togetherErrorCode } from "./errorCode";

export interface NamedTransport {
  /** Prefix for this transport's endpoint and peer ids: `lan` or `nearby`. */
  name: string;
  native: TogetherLanNative;
  /** False: a host on this phone is not advertised here. Searching is unaffected. */
  advertise?: boolean;
}

/**
 * How long a lobby found only on the secondary transport waits before it is
 * offered, so the same lobby found on the primary is joined there instead.
 */
export const SECONDARY_DISCOVERY_DELAY_MS = 2_000;
/**
 * How long a connect may hang before the same lobby's endpoint on the other
 * transport is tried beside it. Above the Nearby SDK's 12 s BLE connect
 * (PER-64), so a slow link that is still working is not raced early.
 */
export const FALLBACK_AFTER_MS = 15_000;

/** One `connect`: the lobby it is for, and what has been tried to reach it. */
interface Attempt {
  lobbyId: string | undefined;
  tried: Set<string>;
  /** Transport name → the endpoint being connected there. */
  pending: Map<string, string>;
  timer?: unknown;
  /** Set until the first native call settles: a failure rejects the caller, not an event. */
  settle?: { resolve(): void; reject(error: unknown): void };
}

/**
 * Runs two untrusted transports as one, for the "Nearby" button on every
 * phone. iPhones find each other on the LAN module's peer-to-peer Wi-Fi,
 * which the Nearby SDK cannot use on iOS (PER-64), while Android only spoke
 * Google Nearby Connections, so an iPhone and an Android phone never found
 * each other. Each phone now advertises and searches on both: a host is
 * reachable whichever transport a guest's phone shares with it.
 *
 * Endpoint and peer ids carry their transport's name as a prefix, so every
 * call is routed back to the transport that reported it. A lobby the primary
 * also finds within `SECONDARY_DISCOVERY_DELAY_MS` is offered once, on the
 * primary. A transport that cannot start, or fails without a peer, leaves the
 * other running; only when neither works does the caller see the failure.
 * Nothing here confers identity or admission: the authenticated session
 * above still verifies every peer.
 *
 * `connect` reaches a lobby, not one endpoint: when the endpoint it is given
 * cannot be connected, the same lobby's endpoint on the other transport is
 * tried, in either direction, and the caller hears of a failure only when
 * none is left (PER-249: an iPhone that found a host on Google Nearby failed
 * there and never tried the LAN endpoint it also had).
 */
export function dualTransport(
  primary: NamedTransport,
  secondary: NamedTransport,
  timers: {
    setTimeout(run: () => void, ms: number): unknown;
    clearTimeout(handle: unknown): void;
  } = {
    setTimeout: (run, ms) => setTimeout(run, ms),
    clearTimeout: (handle) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>),
  },
): TogetherLanNative {
  const transports = [primary, secondary];
  const listeners = new Set<(event: TogetherLanEvent) => void>();
  let running = new Set<string>();
  /** Primary endpoint id → lobby, to suppress the same lobby on the secondary. */
  let primaryLobbies = new Map<string, string>();
  /** Every endpoint id (prefixed) the caller has been told about. */
  let offered = new Set<string>();
  let waiting = new Map<string, unknown>();
  /** Every endpoint found and not lost, offered or not → its lobby. */
  let known = new Map<string, string>();
  /** Endpoints that could not be connected; they no longer hide the other transport's copy. */
  let unreachable = new Set<string>();
  let attempt: Attempt | undefined;
  /** Connections that opened, and ones that failed before opening. */
  const open = new Set<string>();
  const failedPeers = new Set<string>();
  /** Transports whose connect lost the race and may still open late. */
  const lateFrom = new Set<string>();
  let subscriptions: { remove(): void }[] = [];
  /** Set while starting: transports that reported a failure mid-start. */
  let starting: Map<string, string> | null = null;

  const emit = (event: TogetherLanEvent) => {
    for (const listener of listeners) listener(event);
  };
  const reset = () => {
    timers.clearTimeout(attempt?.timer);
    attempt = undefined;
    known = new Map();
    unreachable = new Set();
    open.clear();
    failedPeers.clear();
    lateFrom.clear();
    for (const handle of waiting.values()) timers.clearTimeout(handle);
    waiting = new Map();
    primaryLobbies = new Map();
    offered = new Set();
    running = new Set();
  };
  const route = (id: string) => {
    const at = id.indexOf(":");
    const transport = transports.find((t) => t.name === id.slice(0, at));
    if (at < 0 || !transport) throw new Error("unknown_endpoint");
    return { native: transport.native, id: id.slice(at + 1) };
  };
  const onPrimary = (lobbyId: string) =>
    [...primaryLobbies].some(
      ([endpointId, lobby]) =>
        lobby === lobbyId && !unreachable.has(endpointId),
    );
  const transportOf = (id: string) => id.slice(0, id.indexOf(":"));

  /** The same lobby on a transport this attempt is not already using. */
  const alternative = (current: Attempt) =>
    [...known].find(
      ([endpointId, lobbyId]) =>
        lobbyId === current.lobbyId &&
        !current.tried.has(endpointId) &&
        !current.pending.has(transportOf(endpointId)),
    )?.[0];
  const tryEndpoint = (current: Attempt, endpointId: string) => {
    const target = route(endpointId);
    const name = transportOf(endpointId);
    current.tried.add(endpointId);
    current.pending.set(name, endpointId);
    void target.native.connect(target.id).then(
      () => {
        current.settle?.resolve();
        current.settle = undefined;
      },
      (error) => {
        if (attempt !== current) {
          // Over already: the other transport opened, a newer connect replaced
          // it, or a stop ended it. Only a caller still waiting is told.
          current.settle?.reject(error);
          current.settle = undefined;
          return;
        }
        if (current.pending.get(name) === endpointId)
          attemptFailed(current, name, error);
      },
    );
  };
  const attemptFailed = (
    current: Attempt,
    name: string,
    error: unknown,
    peerId?: string,
  ) => {
    const endpointId = current.pending.get(name)!;
    current.pending.delete(name);
    unreachable.add(endpointId);
    const next = alternative(current);
    if (next) {
      emit({
        type: "log",
        message: "connect failed; trying the other transport",
        data: {
          transport: name,
          code: togetherErrorCode(error),
          next: transportOf(next),
        },
      });
      tryEndpoint(current, next);
      return;
    }
    if (current.pending.size) return;
    timers.clearTimeout(current.timer);
    attempt = undefined;
    if (current.settle) current.settle.reject(error);
    else
      emit({
        type: "error",
        code: togetherErrorCode(error),
        peerId: peerId ?? endpointId,
      });
  };
  /** Consumes a closing event for a connection that never opened. */
  const closedUnopened = (name: string, peerId: string, code?: string) => {
    if (open.has(peerId)) return false;
    if (failedPeers.has(peerId)) {
      if (code === undefined) failedPeers.delete(peerId);
      return true;
    }
    if (!attempt?.pending.has(name)) {
      // The connect that lost the race failed instead of opening late.
      if (!lateFrom.delete(name)) return false;
      if (code !== undefined) failedPeers.add(peerId);
      return true;
    }
    // Android and the Nearby module report an error and then the closure.
    if (code !== undefined) failedPeers.add(peerId);
    const failure = code ?? "connect_failed";
    attemptFailed(
      attempt,
      name,
      Object.assign(new Error(failure), { code: failure }),
      peerId,
    );
    return true;
  };

  const handle = (t: NamedTransport, event: TogetherLanEvent) => {
    const id = (raw: string) => `${t.name}:${raw}`;
    switch (event.type) {
      case "log":
        emit(event);
        return;
      case "discovered": {
        const endpointId = id(event.endpointId);
        known.set(endpointId, event.lobbyId);
        if (t === primary) {
          primaryLobbies.set(endpointId, event.lobbyId);
          offered.add(endpointId);
          emit({ ...event, endpointId });
          return;
        }
        if (offered.has(endpointId) || waiting.has(endpointId)) return;
        if (onPrimary(event.lobbyId)) return;
        // The primary already failed for this lobby: nothing to wait for.
        if ([...primaryLobbies.values()].includes(event.lobbyId)) {
          offered.add(endpointId);
          emit({ ...event, endpointId });
          return;
        }
        waiting.set(
          endpointId,
          timers.setTimeout(() => {
            waiting.delete(endpointId);
            if (!running.has(t.name) || onPrimary(event.lobbyId)) return;
            offered.add(endpointId);
            emit({ ...event, endpointId });
          }, SECONDARY_DISCOVERY_DELAY_MS),
        );
        return;
      }
      case "lost": {
        const endpointId = id(event.endpointId);
        const timer = waiting.get(endpointId);
        if (timer !== undefined) {
          timers.clearTimeout(timer);
          waiting.delete(endpointId);
        }
        primaryLobbies.delete(endpointId);
        known.delete(endpointId);
        unreachable.delete(endpointId);
        if (offered.delete(endpointId)) emit({ ...event, endpointId });
        return;
      }
      case "connected": {
        const peerId = id(event.peerId);
        if (!event.incoming) {
          if (!attempt?.pending.has(t.name) && lateFrom.delete(t.name)) {
            // The other transport won; this one only opened late.
            failedPeers.add(peerId);
            void t.native.disconnect(event.peerId).catch(() => {});
            return;
          }
          if (attempt?.pending.has(t.name)) {
            timers.clearTimeout(attempt.timer);
            attempt.pending.delete(t.name);
            for (const other of attempt.pending.keys()) lateFrom.add(other);
            attempt.settle?.resolve();
            attempt = undefined;
          }
        }
        open.add(peerId);
        emit({ ...event, peerId });
        return;
      }
      case "disconnected": {
        const peerId = id(event.peerId);
        if (closedUnopened(t.name, peerId)) return;
        open.delete(peerId);
        emit({ ...event, peerId });
        return;
      }
      case "frame":
        emit({ ...event, peerId: id(event.peerId) });
        return;
      case "error":
        if (event.peerId) {
          const peerId = id(event.peerId);
          if (closedUnopened(t.name, peerId, event.code)) return;
          emit({ ...event, peerId });
          return;
        }
        // One transport failing (Bluetooth off, no Wi-Fi) must not end a
        // session the other is still carrying.
        if (starting) {
          starting.set(t.name, event.code);
          return;
        }
        running.delete(t.name);
        if (running.size)
          emit({
            type: "log",
            message: "transport failed; continuing on the other",
            data: { transport: t.name, code: event.code },
          });
        else emit(event);
    }
  };
  /**
   * Once per run, not once per app: framing.ts (Google Nearby) drops events
   * for listeners added before its last `stop`, so a single listener went
   * deaf after the first search and every later join found nothing (PER-249).
   */
  const listen = () => {
    for (const subscription of subscriptions) subscription.remove();
    subscriptions = transports.map((t) =>
      t.native.addListener("onEvent", (event) => handle(t, event)),
    );
  };

  const start = async (
    work: (native: TogetherLanNative) => Promise<void>,
    used: readonly NamedTransport[] = transports,
  ) => {
    reset();
    listen();
    const failed = new Map<string, string>();
    starting = failed;
    let results: PromiseSettledResult<void>[];
    try {
      results = await Promise.allSettled(used.map((t) => work(t.native)));
    } finally {
      starting = null;
    }
    results.forEach((result, index) => {
      const t = used[index]!;
      if (result.status === "fulfilled" && !failed.has(t.name))
        running.add(t.name);
      else
        emit({
          type: "log",
          message: "transport did not start",
          data: { transport: t.name, code: failed.get(t.name) },
        });
    });
    if (running.size) return;
    const rejected = results.find((r) => r.status === "rejected");
    if (rejected) throw (rejected as PromiseRejectedResult).reason;
    const code = failed.get(primary.name) ?? [...failed.values()][0]!;
    throw Object.assign(new Error(code), { code });
  };

  return {
    startHost: (lobbyId) =>
      start(
        (native) => native.startHost(lobbyId),
        transports.filter((t) => t.advertise !== false),
      ),
    startDiscovery: () => start((native) => native.startDiscovery()),
    async connect(endpointId) {
      route(endpointId);
      timers.clearTimeout(attempt?.timer);
      const current: Attempt = {
        lobbyId: known.get(endpointId),
        tried: new Set(),
        pending: new Map(),
      };
      attempt = current;
      lateFrom.clear();
      // Checked again each second: the other endpoint may be found meanwhile.
      const race = () => {
        if (attempt !== current) return;
        const next = alternative(current);
        if (next) tryEndpoint(current, next);
        else current.timer = timers.setTimeout(race, 1_000);
      };
      current.timer = timers.setTimeout(race, FALLBACK_AFTER_MS);
      await new Promise<void>((resolve, reject) => {
        current.settle = { resolve, reject };
        tryEndpoint(current, endpointId);
      });
    },
    async send(peerId, frame) {
      const target = route(peerId);
      await target.native.send(target.id, frame);
    },
    async disconnect(peerId) {
      const target = route(peerId);
      await target.native.disconnect(target.id);
    },
    async stop() {
      reset();
      const results = await Promise.allSettled(
        transports.map((t) => t.native.stop()),
      );
      const failed = results.find((r) => r.status === "rejected");
      if (failed) throw (failed as PromiseRejectedResult).reason;
    },
    addListener(_event, listener) {
      listeners.add(listener);
      return {
        remove() {
          listeners.delete(listener);
        },
      };
    },
  };
}
