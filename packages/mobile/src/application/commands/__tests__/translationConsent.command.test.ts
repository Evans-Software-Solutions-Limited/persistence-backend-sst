import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { InMemoryAuthAdapter } from "@/adapters/auth/__tests__/in-memory-auth.adapter";
import { InMemoryStorageAdapter } from "@/adapters/storage/__tests__/in-memory-storage.adapter";
import {
  agreedOn,
  consentOf,
} from "@/ui/containers/__tests__/translationConsentKit";
import { processSyncQueue } from "../sync.command";
import {
  agreeToTranslationCommand,
  declineTranslationCommand,
  queuedTranslationChoices,
  reconcileTranslationConsents,
} from "../translationConsent.command";

const U = "user-1";
const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function setup(status: number | "offline" = 200) {
  const api = new InMemoryApiAdapter();
  const storage = new InMemoryStorageAdapter();
  const auth = new InMemoryAuthAdapter();
  const sent: unknown[] = [];
  globalThis.fetch = (async (_url: string, init: { body: string }) => {
    if (status === "offline") throw new TypeError("Network request failed");
    sent.push(JSON.parse(init.body).choice);
    return {
      ok: status < 400,
      status,
      text: async () => "{}",
      json: async () => ({}),
    };
  }) as never;
  api.translationConsents = [consentOf(), consentOf({ relationshipId: "r2" })];
  storage.cacheTranslationConsents(U, api.translationConsents);
  const deps = { api, auth, storage, userId: U };
  const states = () =>
    storage.getCachedTranslationConsents(U)!.map((c) => c.state);
  const sync = () => processSyncQueue(storage, auth, "https://api.test");
  return { api, storage, deps, sent, states, sync };
}

it("a no counts here at once, only for that coach and that account", async () => {
  const { deps, storage, states, sent, sync } = setup();
  declineTranslationCommand(deps, "rel-1", "not_now", "chat");
  expect(states()).toEqual(["off", "ask"]);
  // An old list from the server doesn't bring the question back.
  const server = [agreedOn(), consentOf({ relationshipId: "r2" })];
  expect(
    reconcileTranslationConsents(storage, U, server).map((c) => c.state),
  ).toEqual(["off", "ask"]);
  expect(reconcileTranslationConsents(storage, "user-2", server)).toEqual(
    server,
  );
  await sync();
  expect(sent).toEqual(["not_now"]);
  expect(queuedTranslationChoices(storage, U)).toEqual([]);
});

it("queues a no even before the list has ever been read", () => {
  const { deps, storage } = setup();
  storage.clearAll();
  declineTranslationCommand(deps, "rel-1", "turn_off", "language");
  expect(queuedTranslationChoices(storage, U)).toHaveLength(1);
  expect(storage.getCachedTranslationConsents(U)).toBeNull();
});

it.each([404, 409])("a no the server answers %i is let go", async (status) => {
  const { deps, storage, sync } = setup(status);
  declineTranslationCommand(deps, "rel-1", "turn_off", "language");
  await sync();
  expect(storage.getUncompletedMutations()).toEqual([]);
  expect(storage.getFailedExhaustedEntries()).toEqual([]);
});

it("a yes is saved by the server before it counts", async () => {
  const { api, deps, states } = setup();
  api.translationChoiceErrors = [
    { kind: "api", code: "network", message: "offline" },
  ];
  const refused = await agreeToTranslationCommand(deps, "rel-1", "chat");
  expect(refused.ok).toBe(false);
  expect(states()).toEqual(["ask", "ask"]);
  const saved = await agreeToTranslationCommand(deps, "rel-1", "chat");
  expect(saved.ok).toBe(true);
  expect(states()).toEqual(["on", "ask"]);
});

it("an earlier no is sent before a yes, never after it", async () => {
  const { api, deps, sent, states } = setup();
  declineTranslationCommand(deps, "rel-1", "not_now", "chat");
  const save = jest.spyOn(api, "saveTranslationConsent");
  save.mockImplementationOnce(async (...a) => {
    expect(sent).toEqual(["not_now"]);
    return InMemoryApiAdapter.prototype.saveTranslationConsent.apply(api, a);
  });
  const saved = await agreeToTranslationCommand(deps, "rel-1", "chat");
  expect(saved.ok).toBe(true);
  expect(states()[0]).toBe("on");
});

it("a yes waits while an earlier no can't be sent", async () => {
  const { api, deps, states } = setup("offline");
  declineTranslationCommand(deps, "rel-1", "not_now", "chat");
  const saved = await agreeToTranslationCommand(deps, "rel-1", "chat");
  expect(saved.ok).toBe(false);
  expect(api.translationChoices).toEqual([]);
  expect(states()[0]).toBe("off");
});
