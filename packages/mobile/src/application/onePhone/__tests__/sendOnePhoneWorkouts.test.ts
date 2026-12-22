import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  editRow,
  startOnePhone,
  toSentWorkout,
  type OnePhoneContact,
} from "@/domain/services/onePhoneSession";
import {
  onePhoneSessionKey,
  useOnePhoneSessionStore as store,
} from "@/state/one-phone-session";
import {
  at,
  fakeApi,
  jo,
  ME,
  mintUuid,
  ok,
  ownSession,
  refuse,
  sam,
  SENDER as OTHER,
} from "@/ui/presenters/onePhone/__tests__/onePhoneFixtures";
import { sendOnePhoneWorkouts } from "../sendOnePhoneWorkouts";

jest.mock("@react-native-async-storage/async-storage", () => {
  const kept = new Map<string, string>();
  return {
    __esModule: true,
    default: {
      getItem: jest.fn(async (key: string) => kept.get(key) ?? null),
      setItem: jest.fn(
        async (key: string, value: string) => void kept.set(key, value),
      ),
      clear: async () => kept.clear(),
    },
  };
});

let api: ReturnType<typeof fakeApi>;
let signedIn: string;
const send = (userId = ME) =>
  sendOnePhoneWorkouts({
    userId,
    api,
    isCurrent: async () => signedIn === userId,
  });
/** A finished workout with a logged set for each of these partners. */
function finished(people: OnePhoneContact[] = [jo, sam], id = "local-1") {
  let live = startOnePhone(ownSession({ id }), people, mintUuid);
  for (const p of live.partners)
    live = editRow(live, p.userId, Object.values(p.rows)[0]![0]!.setId, {
      reps: 8,
      weightKg: 70,
    });
  const sent = toSentWorkout(
    live,
    { startedAt: at(17, 18, 5), completedAt: at(17, 18, 57) },
    mintUuid,
  )!;
  return { live, sent };
}
async function queue(...args: Parameters<typeof finished>) {
  const { live, sent } = finished(...args);
  await store.getState().begin(ME, live);
  await store.getState().finish(ME, live.localSessionId, sent);
  return sent;
}
/** What a killed app comes back to: only what reached the disk. */
const restart = async (userId = ME) => {
  store.getState().reset();
  await store.getState().load(userId);
};
const statuses = () =>
  store.getState().sent.flatMap((w) => w.partners.map((p) => p.status));

beforeEach(async () => {
  store.getState().reset();
  await AsyncStorage.clear();
  jest.clearAllMocks();
  api = fakeApi();
  signedIn = ME;
  await store.getState().load(ME);
});

it("sends each half once and remembers it after a restart", async () => {
  const sent = await queue();
  await send();
  await send();
  await restart();
  await send();
  expect(api.send.mock.calls).toEqual(
    sent.partners.map((p) => [p.key, p.body]),
  );
  expect(statuses()).toEqual(["waiting", "waiting"]);
  expect(store.getState().sent[0]!.partners[0]).toMatchObject({
    body: null,
    expiresAt: at(19, 19, 2),
  });
});

it("survives being killed offline, then sends the same half under the same key", async () => {
  const sent = await queue([jo]);
  api.send.mockResolvedValueOnce(refuse(undefined, "network"));
  await send();
  expect(statuses()).toEqual(["unsent"]);
  await restart();
  expect(statuses()).toEqual(["unsent"]);
  await send();
  expect(api.send).toHaveBeenCalledTimes(2);
  expect(api.send).toHaveBeenLastCalledWith(
    sent.partners[0]!.key,
    sent.partners[0]!.body,
  );
  expect(statuses()).toEqual(["waiting"]);
});

it("joins a second send to the one in flight", async () => {
  await queue([jo]);
  let answer!: (v: never) => void;
  api.send.mockReturnValueOnce(new Promise((r) => (answer = r as never)));
  const first = send();
  const second = send();
  await new Promise((r) => setTimeout(r));
  answer(
    ok({
      id: OTHER,
      status: "waiting",
      expiresAt: at(19, 1),
      resolvedAt: null,
    }) as never,
  );
  await Promise.all([first, second]);
  expect(api.send).toHaveBeenCalledTimes(1);
});

it.each([undefined, "RATE_LIMITED"])(
  "stops at a fault (%s) and leaves the rest for next time",
  async (code) => {
    await queue();
    api.send.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: "api",
        code: "server",
        status: 429,
        togetherCode: code,
      } as never,
    });
    await send();
    expect(api.send).toHaveBeenCalledTimes(1);
    expect(statuses()).toEqual(["unsent", "unsent"]);
  },
);

it("keeps a half on the phone when access has ended, and still tries the others", async () => {
  await queue();
  api.send.mockResolvedValueOnce(refuse("PAID_REQUIRED"));
  await send();
  expect(statuses()).toEqual(["unsent", "waiting"]);
  expect(store.getState().sent[0]!.partners[0]).toMatchObject({ held: true });
  // Offline since: no longer something the server said.
  api.send.mockRejectedValueOnce(new Error("offline"));
  await send();
  expect(store.getState().sent[0]!.partners[0]).toMatchObject({
    held: false,
    status: "unsent",
  });
  await send();
  expect(statuses()).toEqual(["waiting", "waiting"]);
});

it("shows Not saved, for good, when the server will never take it", async () => {
  await queue([jo]);
  api.send.mockResolvedValueOnce(refuse("NOT_PARTNER"));
  await send();
  await send();
  expect(api.send).toHaveBeenCalledTimes(1);
  expect(statuses()).toEqual(["not_saved"]);
  expect(store.getState().sent[0]!.partners[0]!.declined).toBeUndefined();
});

it("sends the older workout first", async () => {
  const older = await queue([jo], "local-1");
  const newer = await queue([jo], "local-2");
  await send();
  expect(api.send.mock.calls.map(([, b]) => b.clientWorkoutId)).toEqual([
    older.clientWorkoutId,
    newer.clientWorkoutId,
  ]);
});

describe("two accounts on one phone", () => {
  it("never sends one account's half as another, and never shows it to them", async () => {
    await queue([jo]);
    signedIn = OTHER;
    await send();
    expect(api.send).not.toHaveBeenCalled();
    await store.getState().load(OTHER);
    expect(store.getState()).toMatchObject({
      userId: OTHER,
      live: null,
      sent: [],
      contacts: [],
    });
    await send(OTHER);
    await send(ME);
    expect(api.send).not.toHaveBeenCalled();
    signedIn = ME;
    await restart();
    await send();
    expect(api.send).toHaveBeenCalledTimes(1);
  });
  it("ignores a late answer for the account that left", async () => {
    const sent = await queue([jo]);
    let answer!: (v: never) => void;
    api.send.mockReturnValueOnce(new Promise((r) => (answer = r as never)));
    const running = send();
    await new Promise((r) => setTimeout(r));
    await store.getState().load(OTHER);
    answer(refuse("NOT_PARTNER") as never);
    await running;
    expect(store.getState()).toMatchObject({ userId: OTHER, sent: [] });
    await restart();
    // Still theirs to send; a repeat of the same half reads the first back.
    expect(store.getState().sent[0]!.partners[0]).toMatchObject({
      status: "unsent",
      key: sent.partners[0]!.key,
    });
  });
});

describe("the record on disk", () => {
  it("moves a finished workout to the outbox in one write", async () => {
    const { live, sent } = finished();
    await store.getState().begin(ME, live);
    (AsyncStorage.setItem as jest.Mock).mockClear();
    await store.getState().finish(ME, live.localSessionId, sent);
    expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
    const [, raw] = (AsyncStorage.setItem as jest.Mock).mock.calls[0];
    expect(JSON.parse(raw)).toMatchObject({
      live: null,
      sent: [{ clientWorkoutId: live.clientWorkoutId }],
    });
  });
  it("lets go of old settled workouts, never an unsent one", async () => {
    await queue([jo], "keep");
    for (let i = 0; i < 101; i++) {
      const w = await queue([sam], `s${i}`);
      await store
        .getState()
        .settle(ME, w.clientWorkoutId, sam.userId, { status: "saved" });
    }
    await queue([sam], "last");
    const { sent } = store.getState();
    expect(sent).toHaveLength(102);
    expect(sent.at(-1)!.localSessionId).toBe("keep");
  });
  it("marks a decline only when it was theirs, and leaves others alone", async () => {
    const w = await queue();
    await send();
    const [a] = store.getState().sent[0]!.partners;
    await store
      .getState()
      .settle(ME, w.clientWorkoutId, sam.userId, { serverId: "other" });
    await store.getState().receive(ME, w.clientWorkoutId, [
      {
        id: a!.serverId!,
        status: "not_saved",
        expiresAt: null,
        resolvedAt: at(18, 9),
      },
    ]);
    const [first, second] = store.getState().sent[0]!.partners;
    expect(first).toMatchObject({ status: "not_saved", declined: true });
    expect(second).toMatchObject({ status: "waiting" });
  });
  it("starts empty from a damaged record, and writes nothing over an unreadable one", async () => {
    for (const raw of ["{", "3", '{"live":{},"sent":[{}],"contacts":3}']) {
      await AsyncStorage.setItem(onePhoneSessionKey(ME), raw);
      await restart();
      expect(store.getState()).toMatchObject({
        ready: true,
        live: null,
        sent: [],
        contacts: [],
      });
    }
    store.getState().reset();
    (AsyncStorage.setItem as jest.Mock).mockClear();
    (AsyncStorage.getItem as jest.Mock).mockRejectedValue(new Error("disk"));
    await store.getState().saveContacts(ME, [jo]);
    expect(store.getState().ready).toBe(false);
    expect(AsyncStorage.setItem).not.toHaveBeenCalled();
    (AsyncStorage.getItem as jest.Mock).mockResolvedValue(null);
    await store.getState().saveContacts(ME, [jo]);
    expect(store.getState().contacts).toEqual([jo]);
  });
  it("only touches the workout it was asked about", async () => {
    const { live } = finished();
    await store.getState().begin(ME, live);
    await store.getState().drop(ME, "another");
    await store.getState().finish(ME, "another", null);
    await store.getState().update(ME, "another", (l) => ({ ...l, name: "x" }));
    expect(store.getState().live).toEqual(live);
    await store.getState().drop(ME, live.localSessionId);
    expect(store.getState().live).toBeNull();
  });
});
