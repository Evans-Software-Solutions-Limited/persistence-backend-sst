import { PROFILE_PAGE_FIXTURE } from "@/adapters/api/__tests__/fixtures/profile-page.fixture";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import {
  marketChangeFailed,
  marketChangeGivenUp,
} from "@/application/foodMarket";
import {
  orderedPreferences,
  preferenceGivenUp,
  type OrderedPreference,
} from "../profile-preference-queue";
import { processSyncQueue } from "../sync.command";
import {
  updateProfileCommand,
  type UpdateProfileInput,
} from "../update-profile.command";

/**
 * PER-246: whatever order choices, sends, failures and retries happen in, the
 * account ends on the last choice of each ordered setting. The sequences are
 * random but the seed is fixed, so a failure always comes back.
 */

jest.mock("@/lib/sentry", () => ({ captureSyncFailure: jest.fn() }));
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: "staging" } } },
}));

const USER = "user-1";
const SEED = 246;
const SEQUENCES = 400;
const STEPS = 40;
const VALUES = {
  showTemplateWorkouts: [true, false],
  language: ["en", "de"],
  nutritionMarket: ["en-GB", "de-DE"],
} as const;
const NAMES = Object.keys(VALUES) as OrderedPreference[];

/** mulberry32: a small generator with a fixed seed. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Request = {
  body: Record<string, unknown>;
  /** Which queued change it sends. */
  key: string | undefined;
  profile: boolean;
  answer: (response: unknown) => void;
  drop: (error: Error) => void;
};

const realFetch = global.fetch;
afterAll(() => {
  global.fetch = realFetch;
});

async function play(seed: number) {
  const next = random(seed);
  const one = <T>(list: readonly T[]) =>
    list[Math.floor(next() * list.length)]!;
  const storage = new InMemoryStorageAdapter();
  storage.cacheProfilePage(USER, PROFILE_PAGE_FIXTURE);
  const auth = new InMemoryAuthAdapter();
  const log: string[] = [];
  const onItsWay: Request[] = [];
  const account: Record<string, unknown> = {};
  const last: Partial<Record<OrderedPreference, unknown>> = {};
  /** The queued change that holds each setting's last choice. */
  const holder: Partial<Record<OrderedPreference, string | null>> = {};
  /** Settings whose last choice the server has accepted, and said so. */
  const accepted = new Set<OrderedPreference>();

  global.fetch = ((
    url: string,
    init: { body: string; headers: Record<string, string> },
  ) =>
    new Promise((answer, drop) =>
      onItsWay.push({
        body: JSON.parse(init.body),
        key: init.headers["Idempotency-Key"],
        profile: url.endsWith("/profile"),
        answer,
        drop,
      }),
    )) as unknown as typeof fetch;

  const settle = async () => {
    for (let i = 0; i < 40; i++) await Promise.resolve();
  };
  const sends: Promise<unknown>[] = [];
  const send = (later: number) =>
    void sends.push(
      processSyncQueue(storage, auth, "https://api.test", {
        now: () => Date.now() + later,
      }),
    );
  const arrive = (request: Request, said: boolean) => {
    if (!request.profile) return;
    Object.assign(account, request.body);
    for (const name of NAMES)
      if (said && request.key === holder[name]) accepted.add(name);
  };
  const reply = (how: string) => {
    const index = Math.floor(next() * onItsWay.length);
    const [request] = onItsWay.splice(index, 1);
    if (!request) return;
    log.push(`${how} ${JSON.stringify(request.body)}`);
    if (how === "accepted" || how === "answer lost")
      arrive(request, how === "accepted");
    if (how === "accepted")
      request.answer({ ok: true, json: async () => ({ data: {} }) });
    else if (how === "refused" || how === "server error")
      request.answer({
        ok: false,
        status: how === "refused" ? 400 : 500,
        text: async () => how,
      });
    else request.drop(new TypeError("Network request failed"));
  };
  const pick = () => {
    const patch: Record<string, unknown> = {};
    do {
      const name = one(NAMES);
      patch[name] = one<unknown>(VALUES[name]);
    } while (next() < 0.2);
    for (const name of NAMES)
      if (name in patch) {
        last[name] = patch[name];
        accepted.delete(name);
      }
    log.push(`pick ${JSON.stringify(patch)}`);
    updateProfileCommand(
      { storage, userId: USER },
      patch as UpdateProfileInput,
    );
    const newest = storage.getQueuedEntriesForEntity("profile", USER);
    for (const name of NAMES)
      if (name in patch)
        holder[name] = newest.findLast((entry) =>
          orderedPreferences(entry.payload).includes(name),
        )?.idempotencyKey;
  };

  for (let step = 0; step < STEPS; step++) {
    const roll = next();
    if (roll < 0.3) pick();
    else if (roll < 0.37) {
      log.push("edit name");
      updateProfileCommand(
        { storage, userId: USER },
        { fullName: `Name ${step}` },
      );
    } else if (roll < 0.42) {
      log.push("unrelated change");
      storage.enqueueMutation({
        entityType: "measurement",
        entityId: `m-${step}`,
        operation: "create",
        payload: {},
        endpoint: "/measurements",
        method: "POST",
      });
    } else if (roll < 0.62) {
      log.push("send");
      send(one([0, 600_000]));
    } else if (roll < 0.92)
      reply(
        one([
          "accepted",
          "accepted",
          "answer lost",
          "refused",
          "server error",
          "never arrived",
        ]),
      );
    else {
      const failed = storage.getFailedExhaustedEntries();
      if (failed.length === 0) continue;
      const { id, payload } = one(failed);
      log.push(`retry by hand ${payload}`);
      storage.resetFailedEntries([id]);
    }
    await settle();
  }

  /** The connection is back and the server accepts everything. */
  const finish = async () => {
    for (let round = 0; round < 60; round++) {
      send(600_000);
      await settle();
      while (onItsWay.length > 0) {
        reply("accepted");
        await settle();
      }
      if (storage.getPendingMutations().length === 0) break;
    }
    await Promise.all(sends);
  };
  const givenUp = (name: OrderedPreference) =>
    preferenceGivenUp(storage, USER, name, last[name]);

  await finish();
  // Only refused changes are left. None may claim a choice that was accepted.
  const falseNotes = NAMES.filter(
    (name) => accepted.has(name) && givenUp(name),
  );
  const lostChoices = NAMES.filter(
    (name) => name in last && !givenUp(name) && account[name] !== last[name],
  );

  storage.resetFailedEntries(
    storage.getFailedExhaustedEntries().map((entry) => entry.id),
  );
  await finish();
  const held = Object.fromEntries(
    NAMES.filter((name) => name in last).map((name) => [name, account[name]]),
  );
  return {
    log,
    falseNotes,
    lostChoices,
    held,
    last,
    unsent: storage.getQueuedEntriesForEntity("profile", USER).length,
    notes: [
      ...NAMES.filter(givenUp),
      ...(marketChangeGivenUp(storage, USER) ? ["given up"] : []),
      ...(marketChangeFailed(storage, USER) ? ["failed"] : []),
    ],
  };
}

it("ends on the last choice, with no false note, whatever happens on the way", async () => {
  const quiet = [
    jest.spyOn(console, "warn").mockImplementation(() => {}),
    jest.spyOn(console, "error").mockImplementation(() => {}),
  ];
  const seen = new Set<string>();
  for (let i = 0; i < SEQUENCES; i++) {
    const { log, last, ...end } = await play(SEED + i);
    for (const line of log) seen.add(line.split(" {")[0]!);
    const right = {
      falseNotes: [],
      lostChoices: [],
      held: last,
      unsent: 0,
      notes: [],
    };
    try {
      expect(end).toEqual(right);
    } catch (error) {
      // The steps that led to it.
      throw new Error(
        `Sequence ${i}:\n${log.join("\n")}\n${(error as Error).message}`,
      );
    }
  }
  // Every kind of step really happened.
  expect([...seen].sort()).toEqual([
    "accepted",
    "answer lost",
    "edit name",
    "never arrived",
    "pick",
    "refused",
    "retry by hand",
    "send",
    "server error",
    "unrelated change",
  ]);
  quiet.forEach((spy) => spy.mockRestore());
}, 60_000);

it.each(NAMES)(
  "doesn't put a new %s in a row older than one being sent",
  (name) => {
    const [first, second] = VALUES[name];
    const storage = new InMemoryStorageAdapter();
    const change = (patch: Record<string, unknown>) =>
      updateProfileCommand(
        { storage, userId: USER },
        patch as UpdateProfileInput,
      );
    const rows = () => storage.getQueuedEntriesForEntity("profile", USER);
    // An edit fails, and waits, just after the first choice has left.
    change({ fullName: "Older" });
    const [older] = rows();
    storage.markMutationInFlight(older!.id);
    change({ [name]: first });
    storage.markMutationInFlight(rows()[1]!.id);
    storage.markMutationFailed(older!.id, "slow");

    change({ [name]: second });
    // An edit to anything else still joins the row that waits.
    change({ fullName: "Newer" });
    expect(rows().map((entry) => JSON.parse(entry.payload))).toEqual([
      { fullName: "Older" },
      { [name]: first },
      { [name]: second, fullName: "Newer" },
    ]);
  },
);
