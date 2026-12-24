import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../../modules/together-lan";
import { frameNearby } from "../../../../modules/together-nearby/framing";
import {
  dualTransport,
  FALLBACK_AFTER_MS,
  SECONDARY_DISCOVERY_DELAY_MS,
} from "../dualTransport";

const LOBBY = "8f8a2c8e-7f0b-4b5e-9a39-0c2f7d6f1a11";
const OTHER = "1c7c3f1e-2b6a-4d0e-8f1f-5a8b2c3d4e5f";

function fake() {
  let emit: (event: TogetherLanEvent) => void = () => {};
  const native = {
    startHost: jest.fn(async (_lobby: string) => {}),
    startDiscovery: jest.fn(async () => {}),
    connect: jest.fn(async (_id: string) => {}),
    send: jest.fn(async (_id: string, _frame: string) => {}),
    disconnect: jest.fn(async (_id: string) => {}),
    stop: jest.fn(async () => {}),
    addListener: jest.fn(
      (_event: "onEvent", listener: (event: TogetherLanEvent) => void) => {
        emit = listener;
        return { remove: jest.fn() };
      },
    ),
  } satisfies TogetherLanNative;
  return { native, emit: (event: TogetherLanEvent) => emit(event) };
}

function setup() {
  jest.useFakeTimers();
  const lan = fake(),
    nearby = fake();
  const dual = dualTransport(
    { name: "lan", native: lan.native },
    { name: "nearby", native: nearby.native },
  );
  const events: TogetherLanEvent[] = [];
  const sub = dual.addListener("onEvent", (e) => events.push(e));
  return { lan, nearby, dual, events, sub };
}
afterEach(() => jest.useRealTimers());

it("searches on both transports and offers a host found only on the secondary after a short wait", async () => {
  // An iPhone (LAN first) finds an Android host that only Nearby can reach.
  const { lan, nearby, dual, events } = setup();
  await dual.startDiscovery();
  expect(lan.native.startDiscovery).toHaveBeenCalled();
  expect(nearby.native.startDiscovery).toHaveBeenCalled();
  nearby.emit({ type: "discovered", endpointId: "e1", lobbyId: LOBBY });
  expect(events).toEqual([]);
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  expect(events).toEqual([
    { type: "discovered", endpointId: "nearby:e1", lobbyId: LOBBY },
  ]);
  // Calls and events stay on the transport that found the host.
  await dual.connect("nearby:e1");
  expect(nearby.native.connect).toHaveBeenCalledWith("e1");
  expect(lan.native.connect).not.toHaveBeenCalled();
  nearby.emit({ type: "connected", peerId: "p1", incoming: false });
  nearby.emit({ type: "frame", peerId: "p1", frame: "x" });
  await dual.send("nearby:p1", "hello");
  await dual.disconnect("nearby:p1");
  expect(nearby.native.send).toHaveBeenCalledWith("p1", "hello");
  expect(nearby.native.disconnect).toHaveBeenCalledWith("p1");
  nearby.emit({ type: "disconnected", peerId: "p1" });
  nearby.emit({ type: "error", code: "read_failed", peerId: "p1" });
  expect(events.slice(1)).toEqual([
    { type: "connected", peerId: "nearby:p1", incoming: false },
    { type: "frame", peerId: "nearby:p1", frame: "x" },
    { type: "disconnected", peerId: "nearby:p1" },
    { type: "error", code: "read_failed", peerId: "nearby:p1" },
  ]);
  nearby.emit({ type: "lost", endpointId: "e1" });
  expect(events.at(-1)).toEqual({ type: "lost", endpointId: "nearby:e1" });
  await expect(dual.connect("bluetooth:e1")).rejects.toThrow(
    "unknown_endpoint",
  );
  await expect(dual.send("no-prefix", "x")).rejects.toThrow("unknown_endpoint");
});

it("offers a lobby both transports find once, on the primary", async () => {
  // Two iPhones keep using peer-to-peer Wi-Fi, which the Nearby SDK lacks.
  const { lan, nearby, dual, events } = setup();
  await dual.startDiscovery();
  nearby.emit({ type: "discovered", endpointId: "n1", lobbyId: LOBBY });
  lan.emit({ type: "discovered", endpointId: "l1", lobbyId: LOBBY });
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  // Found on the primary first: the secondary's copy is never offered.
  nearby.emit({ type: "discovered", endpointId: "n2", lobbyId: LOBBY });
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  expect(events).toEqual([
    { type: "discovered", endpointId: "lan:l1", lobbyId: LOBBY },
  ]);
  // A secondary endpoint lost before its wait ends is never offered.
  nearby.emit({ type: "discovered", endpointId: "n3", lobbyId: OTHER });
  nearby.emit({ type: "lost", endpointId: "n3" });
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  // Repeated reports of an offered endpoint are not offered twice.
  nearby.emit({ type: "discovered", endpointId: "n4", lobbyId: OTHER });
  nearby.emit({ type: "discovered", endpointId: "n4", lobbyId: OTHER });
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  nearby.emit({ type: "discovered", endpointId: "n4", lobbyId: OTHER });
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  expect(events.slice(1)).toEqual([
    { type: "discovered", endpointId: "nearby:n4", lobbyId: OTHER },
  ]);
  // Once the primary loses it, the lobby can be offered on the secondary.
  lan.emit({ type: "lost", endpointId: "l1" });
  nearby.emit({ type: "discovered", endpointId: "n5", lobbyId: LOBBY });
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  expect(events.slice(2)).toEqual([
    { type: "lost", endpointId: "lan:l1" },
    { type: "discovered", endpointId: "nearby:n5", lobbyId: LOBBY },
  ]);
  expect(lan.native.connect).not.toHaveBeenCalled();
});

it("hosts on both transports and keeps going when one cannot start or fails", async () => {
  const { lan, nearby, dual, events } = setup();
  nearby.native.startHost.mockRejectedValueOnce(
    Object.assign(new Error("denied"), { code: "permission_denied" }),
  );
  await dual.startHost(LOBBY);
  expect(lan.native.startHost).toHaveBeenCalledWith(LOBBY);
  expect(events).toEqual([
    expect.objectContaining({
      type: "log",
      message: "transport did not start",
    }),
  ]);
  lan.emit({ type: "connected", peerId: "g", incoming: true });
  expect(events.at(-1)).toEqual({
    type: "connected",
    peerId: "lan:g",
    incoming: true,
  });
  // Both running: one transport failing is logged, not fatal.
  await dual.startHost(LOBBY);
  lan.emit({ type: "error", code: "listener_failed" });
  expect(events.at(-1)).toMatchObject({
    type: "log",
    data: { transport: "lan", code: "listener_failed" },
  });
  // The last one failing is.
  nearby.emit({ type: "error", code: "advertising_failed" });
  expect(events.at(-1)).toEqual({ type: "error", code: "advertising_failed" });
});

it("fails a start only when neither transport starts", async () => {
  const { lan, nearby, dual } = setup();
  const denied = Object.assign(new Error("wifi"), { code: "wifi_unavailable" });
  lan.native.startDiscovery.mockRejectedValueOnce(denied);
  nearby.native.startDiscovery.mockRejectedValueOnce(new Error("nearby"));
  await expect(dual.startDiscovery()).rejects.toBe(denied);
  // A transport that reports an error while starting counts as not started.
  lan.native.startHost.mockImplementationOnce(async () => {
    lan.emit({ type: "error", code: "advertising_failed" });
  });
  nearby.native.startHost.mockImplementationOnce(async () => {
    nearby.emit({ type: "error", code: "advertising_failed" });
  });
  await expect(dual.startHost(LOBBY)).rejects.toMatchObject({
    code: "advertising_failed",
  });
});

it("stops both transports, drops pending offers and reports a failed stop", async () => {
  const { lan, nearby, dual, events, sub } = setup();
  await dual.startDiscovery();
  nearby.emit({ type: "discovered", endpointId: "n1", lobbyId: LOBBY });
  await dual.stop();
  jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
  expect(events).toEqual([]);
  expect(lan.native.stop).toHaveBeenCalled();
  expect(nearby.native.stop).toHaveBeenCalled();
  nearby.native.stop.mockRejectedValueOnce(new Error("stop"));
  await expect(dual.stop()).rejects.toThrow("stop");
  expect(lan.native.stop).toHaveBeenCalledTimes(2);
  lan.emit({ type: "log", message: "sdk" });
  expect(events).toEqual([{ type: "log", message: "sdk" }]);
  sub.remove();
  lan.emit({ type: "log", message: "after" });
  expect(events).toHaveLength(1);
});

describe("listening across runs", () => {
  it("still hears Google Nearby after a stop: a search, then the join that follows it", async () => {
    // framing.ts ties a listener to the run it was added in. One listener for
    // the app's lifetime left every search after the first stop deaf.
    jest.useFakeTimers();
    const lan = fake(),
      raw = fake();
    const dual = dualTransport(
      { name: "lan", native: lan.native },
      { name: "nearby", native: frameNearby(raw.native) },
    );
    const events: TogetherLanEvent[] = [];
    dual.addListener("onEvent", (e) => events.push(e));
    for (const run of ["search", "join"]) {
      await dual.startDiscovery();
      raw.emit({ type: "discovered", endpointId: run, lobbyId: LOBBY });
      jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
      expect(events.at(-1)).toEqual({
        type: "discovered",
        endpointId: `nearby:${run}`,
        lobbyId: LOBBY,
      });
      await dual.stop();
    }
    expect(events.filter((e) => e.type === "discovered")).toHaveLength(2);
  });
});

describe("a failed connect falls back to the other transport", () => {
  const connected = (events: TogetherLanEvent[]) =>
    events.filter((e) => e.type !== "log" && e.type !== "discovered");

  it.each([
    ["iPhone guest: Google Nearby fails, LAN connects", "nearby", "lan"],
    ["Android guest: LAN fails, Google Nearby connects", "lan", "nearby"],
  ])("%s", async (_name, first, second) => {
    const { lan, nearby, dual, events } = setup();
    const side = { lan, nearby } as Record<string, ReturnType<typeof fake>>;
    await dual.startDiscovery();
    side[first]!.emit({ type: "discovered", endpointId: "a", lobbyId: LOBBY });
    side[second]!.emit({ type: "discovered", endpointId: "b", lobbyId: LOBBY });
    side[second]!.emit({ type: "discovered", endpointId: "c", lobbyId: OTHER });
    await dual.connect(`${first}:a`);
    side[first]!.emit({ type: "error", code: "connect_failed", peerId: "p" });
    side[first]!.emit({ type: "disconnected", peerId: "p" });
    // The same lobby, never another one, and the caller hears nothing yet.
    expect(side[second]!.native.connect).toHaveBeenCalledTimes(1);
    expect(side[second]!.native.connect).toHaveBeenCalledWith("b");
    expect(connected(events)).toEqual([]);
    side[second]!.emit({ type: "connected", peerId: "q", incoming: false });
    expect(connected(events)).toEqual([
      { type: "connected", peerId: `${second}:q`, incoming: false },
    ]);
  });

  it("falls back when the native call itself is rejected, counting its events and rejection once", async () => {
    const { lan, nearby, dual, events } = setup();
    await dual.startDiscovery();
    lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
    nearby.emit({ type: "discovered", endpointId: "n", lobbyId: LOBBY });
    nearby.native.connect.mockImplementationOnce(async () => {
      nearby.emit({ type: "error", code: "connect_failed", peerId: "n" });
      nearby.emit({ type: "disconnected", peerId: "n" });
      throw Object.assign(new Error("sdk"), { code: "connect_failed" });
    });
    await dual.connect("nearby:n");
    expect(lan.native.connect).toHaveBeenCalledTimes(1);
    lan.emit({ type: "connected", peerId: "p", incoming: false });
    expect(connected(events)).toEqual([
      { type: "connected", peerId: "lan:p", incoming: false },
    ]);
  });

  it("reports one failure, with the native code, when no endpoint is left", async () => {
    const { lan, nearby, dual, events } = setup();
    await dual.startDiscovery();
    lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
    nearby.emit({ type: "discovered", endpointId: "n", lobbyId: LOBBY });
    await dual.connect("lan:l");
    // The LAN module closes a connection that never opened without a code.
    lan.emit({ type: "disconnected", peerId: "p" });
    nearby.emit({ type: "error", code: "connection_rejected", peerId: "n" });
    nearby.emit({ type: "disconnected", peerId: "n" });
    expect(connected(events)).toEqual([
      { type: "error", code: "connection_rejected", peerId: "nearby:n" },
    ]);
    // A rejected native call with nothing left rejects the caller instead.
    nearby.emit({ type: "lost", endpointId: "n" });
    const refused = Object.assign(new Error("x"), { code: "peer_limit" });
    lan.native.connect.mockRejectedValueOnce(refused);
    await expect(dual.connect("lan:l")).rejects.toBe(refused);
    // A connection that closed without a code still says what happened.
    await dual.connect("lan:l");
    lan.emit({ type: "disconnected", peerId: "p2" });
    expect(connected(events).at(-1)).toEqual({
      type: "error",
      code: "connect_failed",
      peerId: "lan:p2",
    });
  });

  it("tries the other endpoint beside one that hangs, keeps whichever opens first and closes the late one", async () => {
    const { lan, nearby, dual, events } = setup();
    await dual.startDiscovery();
    nearby.emit({ type: "discovered", endpointId: "n", lobbyId: LOBBY });
    jest.advanceTimersByTime(SECONDARY_DISCOVERY_DELAY_MS);
    await dual.connect("nearby:n");
    jest.advanceTimersByTime(FALLBACK_AFTER_MS - 1);
    // Found while the first connect is still pending.
    lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
    expect(lan.native.connect).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1);
    expect(lan.native.connect).toHaveBeenCalledWith("l");
    lan.emit({ type: "connected", peerId: "p", incoming: false });
    nearby.emit({ type: "connected", peerId: "n", incoming: false });
    expect(nearby.native.disconnect).toHaveBeenCalledWith("n");
    nearby.emit({ type: "disconnected", peerId: "n" });
    expect(connected(events)).toEqual([
      { type: "connected", peerId: "lan:p", incoming: false },
    ]);
  });

  it("a hanging connect that fails after the other opened says nothing", async () => {
    const { lan, nearby, dual, events } = setup();
    await dual.startDiscovery();
    lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
    nearby.emit({ type: "discovered", endpointId: "n", lobbyId: LOBBY });
    await dual.connect("nearby:n");
    jest.advanceTimersByTime(FALLBACK_AFTER_MS);
    lan.emit({ type: "connected", peerId: "p", incoming: false });
    nearby.emit({ type: "error", code: "read_timeout", peerId: "n" });
    nearby.emit({ type: "disconnected", peerId: "n" });
    expect(connected(events)).toEqual([
      { type: "connected", peerId: "lan:p", incoming: false },
    ]);
    // The connection that is open still reports its own end.
    lan.emit({ type: "error", code: "read_failed", peerId: "p" });
    lan.emit({ type: "disconnected", peerId: "p" });
    expect(connected(events).slice(1)).toEqual([
      { type: "error", code: "read_failed", peerId: "lan:p" },
      { type: "disconnected", peerId: "lan:p" },
    ]);
  });

  describe("a connect promise that rejects after its attempt is over", () => {
    const late = () => {
      let reject!: (error: Error) => void;
      const promise = new Promise<void>((_, no) => (reject = no));
      return { promise, reject: () => reject(new Error("connect_failed")) };
    };
    const flush = () => jest.advanceTimersByTimeAsync(0);
    /** `loser` hangs, so the other transport is tried beside it and opens. */
    async function raced(loser: "lan" | "nearby") {
      const t = setup();
      const [lost, won] =
        loser === "lan" ? [t.lan, t.nearby] : [t.nearby, t.lan];
      const winner = loser === "lan" ? "nearby" : "lan";
      const hanging = late();
      lost.native.connect.mockReturnValueOnce(hanging.promise);
      await t.dual.startDiscovery();
      t.lan.emit({ type: "discovered", endpointId: "e", lobbyId: LOBBY });
      t.nearby.emit({ type: "discovered", endpointId: "e", lobbyId: LOBBY });
      const connecting = t.dual.connect(`${loser}:e`);
      jest.advanceTimersByTime(FALLBACK_AFTER_MS);
      won.emit({ type: "connected", peerId: "w", incoming: false });
      await connecting;
      return { ...t, lost, won, winner, hanging };
    }
    it.each(["lan", "nearby"] as const)(
      "%s lost the race: its rejection says nothing and the open connection carries on",
      async (loser) => {
        const { dual, won, winner, hanging, events } = await raced(loser);
        hanging.reject();
        await flush();
        expect(connected(events)).toEqual([
          { type: "connected", peerId: `${winner}:w`, incoming: false },
        ]);
        await dual.send(`${winner}:w`, "x");
        won.emit({ type: "disconnected", peerId: "w" });
        expect(connected(events).at(-1)).toEqual({
          type: "disconnected",
          peerId: `${winner}:w`,
        });
      },
    );
    it.each(["lan", "nearby"] as const)(
      "%s lost the race: its rejection leaves a newer attempt running, which can still fail over and open",
      async (loser) => {
        const { dual, lost, won, winner, hanging, events } = await raced(loser);
        won.emit({ type: "disconnected", peerId: "w" });
        await dual.connect(`${winner}:e`);
        const attempts = lost.native.connect.mock.calls.length;
        hanging.reject();
        await flush();
        expect(connected(events).filter((e) => e.type === "error")).toEqual([]);
        // The newer attempt is still the live one: its own failure falls back.
        won.emit({ type: "disconnected", peerId: "w2" });
        expect(lost.native.connect).toHaveBeenCalledTimes(attempts + 1);
        lost.emit({ type: "connected", peerId: "again", incoming: false });
        expect(connected(events).at(-1)).toEqual({
          type: "connected",
          peerId: `${loser}:again`,
          incoming: false,
        });
      },
    );
    it("a connect cut short by a stop is still rejected to its caller, and leaves the next run's attempt alone", async () => {
      const { lan, dual, events } = setup();
      const hanging = late();
      lan.native.connect.mockReturnValueOnce(hanging.promise);
      await dual.startDiscovery();
      lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
      const first = dual.connect("lan:l");
      await dual.stop();
      await dual.startDiscovery();
      lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
      await dual.connect("lan:l");
      hanging.reject();
      await expect(first).rejects.toThrow("connect_failed");
      lan.emit({ type: "connected", peerId: "p", incoming: false });
      lan.emit({ type: "error", code: "read_failed", peerId: "p" });
      expect(connected(events)).toEqual([
        { type: "connected", peerId: "lan:p", incoming: false },
        { type: "error", code: "read_failed", peerId: "lan:p" },
      ]);
    });
  });

  it("offers the other transport's copy at once after the first could not connect", async () => {
    const { lan, nearby, dual, events } = setup();
    await dual.startDiscovery();
    lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
    await dual.connect("lan:l");
    lan.emit({ type: "error", code: "connect_failed", peerId: "p" });
    nearby.emit({ type: "discovered", endpointId: "n", lobbyId: LOBBY });
    expect(events.at(-1)).toEqual({
      type: "discovered",
      endpointId: "nearby:n",
      lobbyId: LOBBY,
    });
  });

  it("a stop during a connect ends the attempt", async () => {
    const { lan, nearby, dual, events } = setup();
    await dual.startDiscovery();
    lan.emit({ type: "discovered", endpointId: "l", lobbyId: LOBBY });
    nearby.emit({ type: "discovered", endpointId: "n", lobbyId: LOBBY });
    await dual.connect("lan:l");
    await dual.stop();
    lan.emit({ type: "disconnected", peerId: "p" });
    jest.advanceTimersByTime(FALLBACK_AFTER_MS);
    expect(nearby.native.connect).not.toHaveBeenCalled();
    expect(connected(events)).toEqual([
      { type: "disconnected", peerId: "lan:p" },
    ]);
  });
});

it("hosts only on the first transport when the other is told not to advertise, and still searches on both", async () => {
  const lan = fake(),
    nearby = fake();
  const dual = dualTransport(
    { name: "lan", native: lan.native },
    { name: "nearby", native: nearby.native, advertise: false },
  );
  await dual.startHost(LOBBY);
  expect(lan.native.startHost).toHaveBeenCalledWith(LOBBY);
  expect(nearby.native.startHost).not.toHaveBeenCalled();
  await dual.stop();
  await dual.startDiscovery();
  expect(nearby.native.startDiscovery).toHaveBeenCalled();
});
