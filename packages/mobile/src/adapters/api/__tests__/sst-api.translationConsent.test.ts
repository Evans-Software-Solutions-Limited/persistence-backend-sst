/** SST adapter — agreeing to translation with a coach (PER-246). */
import { TRANSLATION_CONSENT_VERSION } from "@persistence/i18n";

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

// eslint-disable-next-line import/first
import { SSTApiAdapter } from "@/adapters/api/sst-api.adapter";
// eslint-disable-next-line import/first
import { agreedOn } from "@/ui/containers/__tests__/translationConsentKit";

type FetchImpl = (input: unknown, init?: unknown) => Promise<Response>;
const globalScope = globalThis as unknown as { fetch: FetchImpl };
const originalFetch = globalScope.fetch;
afterEach(() => {
  globalScope.fetch = originalFetch;
});

function respond(body: unknown, status = 200): jest.Mock {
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

it("reads where translation stands with each person", async () => {
  const fetchMock = respond({ data: [agreedOn()] });
  const result = await new SSTApiAdapter().getTranslationConsents();
  expect(result.ok && result.value).toEqual([agreedOn()]);
  expect(String(fetchMock.mock.calls[0]?.[0])).toBe(
    "http://test.local/translation-consents",
  );
});

it("sends the choice with the wording on screen and where it was made", async () => {
  const fetchMock = respond({ data: [agreedOn()] });
  const result = await new SSTApiAdapter().saveTranslationConsent(
    "rel-1",
    "agree",
    "chat",
  );
  expect(result.ok && result.value).toEqual([agreedOn()]);
  const [url, init] = fetchMock.mock.calls[0]!;
  expect(String(url)).toBe(
    "http://test.local/clients/me/relationships/rel-1/translation-consent",
  );
  expect(init.method).toBe("POST");
  expect(JSON.parse(init.body)).toEqual({
    choice: "agree",
    source: "chat",
    version: TRANSLATION_CONSENT_VERSION,
  });
});

it("a refusal is a failure, with its status", async () => {
  respond({ code: "consent_wording_changed" }, 409);
  const result = await new SSTApiAdapter().saveTranslationConsent(
    "rel-1",
    "agree",
    "chat",
  );
  expect(!result.ok && result.error.status).toBe(409);
});
