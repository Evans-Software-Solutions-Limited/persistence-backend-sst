/** @jest-environment node */
import type {
  TogetherLanEvent,
  TogetherLanNative,
} from "../../../../modules/together-lan";
import { dualTransport, SECONDARY_DISCOVERY_DELAY_MS } from "../dualTransport";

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
