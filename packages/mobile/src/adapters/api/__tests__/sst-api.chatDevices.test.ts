/**
 * SST adapter — Stream push devices through the server (PER-153). The token
 * always travels in the body, never the URL (the request log keeps paths).
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";

type FetchImpl = (input: any, init?: any) => Promise<Response>;

const globalScope = globalThis as unknown as { fetch: FetchImpl };
const originalFetch = globalScope.fetch;

afterEach(() => {
  globalScope.fetch = originalFetch;
});

function jsonOnce(body: unknown, status = 200): jest.Mock {
  const mock = jest.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
  globalScope.fetch = mock as unknown as FetchImpl;
  return mock;
}

const TOKEN = "apns/secret+token";

describe("SSTApiAdapter — chat push devices", () => {
  it.each([
    [
      "registerChatDevice",
      (a: SSTApiAdapter) =>
        a.registerChatDevice({ token: TOKEN, provider: "apn" }),
      "/chat/devices",
      // No appVariant in the mocked config: a development build.
      { token: TOKEN, provider: "apn", pushProviderName: "ios-development" },
    ],
    [
      "removeChatDevice",
      (a: SSTApiAdapter) => a.removeChatDevice(TOKEN),
      "/chat/devices/remove",
      { token: TOKEN },
    ],
    [
      "releaseChatDevice",
      (a: SSTApiAdapter) => a.releaseChatDevice(TOKEN),
      "/chat/devices/release",
      { token: TOKEN },
    ],
  ])("%s POSTs the token in the body", async (_name, call, path, body) => {
    const fetchMock = jsonOnce({ data: { ok: true } });
    const result = await call(new SSTApiAdapter());
    expect(result).toEqual({ ok: true, value: undefined });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`http://test.local${path}`);
    expect(String(url)).not.toContain("secret");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual(body);
  });

  it("passes failures through with their status", async () => {
    jsonOnce({ code: "chat_push_coach", message: "No" }, 403);
    const registered = await new SSTApiAdapter().registerChatDevice({
      token: TOKEN,
      provider: "firebase",
    });
    expect(registered.ok).toBe(false);
    if (!registered.ok) expect(registered.error.status).toBe(403);

    jsonOnce({ code: "device_not_found" }, 404);
    expect((await new SSTApiAdapter().removeChatDevice(TOKEN)).ok).toBe(false);

    jsonOnce({ code: "rate_limited" }, 429);
    const released = await new SSTApiAdapter().releaseChatDevice(TOKEN);
    expect(!released.ok && released.error.status).toBe(429);
  });
});
