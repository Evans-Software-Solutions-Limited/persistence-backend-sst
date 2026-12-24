/** SST adapter — ask again for a message's translation (PER-246). */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function answer(body: unknown, status = 200): jest.Mock {
  const mock = jest.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  globalThis.fetch = mock as unknown as typeof fetch;
  return mock;
}

it("posts to the message's translation and unwraps the answer", async () => {
  const value = { status: "translated", translation: { text: "Hi" } };
  const sent = answer({ data: value });
  expect(
    await new SSTApiAdapter().retryChatTranslation("coach-1", "a/b"),
  ).toEqual({ ok: true, value });
  const [url, init] = sent.mock.calls[0];
  expect(String(url)).toBe(
    "http://test.local/chat/channels/coach-1/messages/a%2Fb/translation",
  );
  expect(init.method).toBe("POST");
});

it("passes a refusal through", async () => {
  answer({ code: "translation_failed", message: "No" }, 502);
  const result = await new SSTApiAdapter().retryChatTranslation("c", "m");
  expect(!result.ok && result.error.status).toBe(502);
});

it("reports a translation of a coach's text by its ids alone, in one request", async () => {
  const sent = jest.fn(async () => new Response(null, { status: 204 }));
  globalThis.fetch = sent as unknown as typeof fetch;
  expect(await new SSTApiAdapter().reportTranslation(["t-1", "t-2"])).toEqual({
    ok: true,
    value: undefined,
  });
  const [url, init] = sent.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(url)).toBe("http://test.local/translations/report");
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body as string)).toEqual({ ids: ["t-1", "t-2"] });
});

it("reports a translation without sending any text", async () => {
  const sent = jest.fn(async () => new Response(null, { status: 204 }));
  globalThis.fetch = sent as unknown as typeof fetch;
  expect(
    await new SSTApiAdapter().reportChatTranslation("coach-1", "a/b"),
  ).toEqual({ ok: true, value: undefined });
  const [url, init] = sent.mock.calls[0] as unknown as [string, RequestInit];
  expect(String(url)).toBe(
    "http://test.local/chat/channels/coach-1/messages/a%2Fb/translation/report",
  );
  expect(init.method).toBe("POST");
  expect(init.body).toBeUndefined();
});
