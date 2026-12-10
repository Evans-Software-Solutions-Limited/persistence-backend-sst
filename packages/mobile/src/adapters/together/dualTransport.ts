import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../modules/together-lan";

export interface NamedTransport {
  /** Prefix for this transport's endpoint and peer ids: `lan` or `nearby`. */
  name: string;
  native: TogetherLanNative;
}

/**
 * How long a lobby found only on the secondary transport waits before it is
 * offered, so the same lobby found on the primary is joined there instead.
 */
export const SECONDARY_DISCOVERY_DELAY_MS = 2_000;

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
  /** Set while starting: transports that reported a failure mid-start. */
  let starting: Map<string, string> | null = null;

  const emit = (event: TogetherLanEvent) => {
    for (const listener of listeners) listener(event);
  };
  const reset = () => {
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
    [...primaryLobbies.values()].includes(lobbyId);

  const handle = (t: NamedTransport, event: TogetherLanEvent) => {
    const id = (raw: string) => `${t.name}:${raw}`;
    switch (event.type) {
      case "log":
        emit(event);
        return;
      case "discovered": {
        const endpointId = id(event.endpointId);
        if (t === primary) {
          primaryLobbies.set(endpointId, event.lobbyId);
          offered.add(endpointId);
          emit({ ...event, endpointId });
          return;
        }
        if (offered.has(endpointId) || waiting.has(endpointId)) return;
        if (onPrimary(event.lobbyId)) return;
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
        if (offered.delete(endpointId)) emit({ ...event, endpointId });
        return;
      }
      case "connected":
      case "disconnected":
      case "frame":
        emit({ ...event, peerId: id(event.peerId) });
        return;
      case "error":
        if (event.peerId) {
          emit({ ...event, peerId: id(event.peerId) });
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
  for (const t of transports)
    t.native.addListener("onEvent", (event) => handle(t, event));

  const start = async (work: (native: TogetherLanNative) => Promise<void>) => {
    reset();
    const failed = new Map<string, string>();
    starting = failed;
    let results: PromiseSettledResult<void>[];
    try {
      results = await Promise.allSettled(transports.map((t) => work(t.native)));
    } finally {
      starting = null;
    }
    results.forEach((result, index) => {
      const t = transports[index]!;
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
    startHost: (lobbyId) => start((native) => native.startHost(lobbyId)),
    startDiscovery: () => start((native) => native.startDiscovery()),
    async connect(endpointId) {
      const target = route(endpointId);
      await target.native.connect(target.id);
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
