import { withPlatform } from "../../../../__tests__/platform-utils";
import { fetchPolicy } from "../loadPolicy";
const policy = { iosMinimumVersion: "2.0.0", androidMinimumVersion: "1.1.3" };
const original = global.fetch;
const signal = () => new AbortController().signal;
beforeEach(() => {
  global.fetch = jest
    .fn()
    .mockResolvedValue({ ok: true, json: async () => policy });
});
afterEach(() => {
  global.fetch = original;
});
it.each([
  ["ios", "18.6.2", "18.6.2"],
  ["android", 36, "36"],
] as const)(
  "asks its own environment, saying which %s version it runs and nothing about the person",
  async (OS, Version, sent) => {
    const s = signal();
    await withPlatform({ OS, Version }, async () => {
      expect(await fetchPolicy("https://stage/", s)).toEqual(policy);
    });
    expect(global.fetch).toHaveBeenCalledWith("https://stage/app-policy", {
      signal: s,
      headers: {
        Accept: "application/json",
        "X-App-Platform": OS,
        "X-OS-Version": sent,
      },
    });
  },
);
it("rejects refused, malformed and cancelled replies", async () => {
  jest.mocked(fetch).mockResolvedValueOnce({ ok: false } as Response);
  await expect(fetchPolicy("stage", signal())).rejects.toThrow(
    "policy-unavailable",
  );
  jest
    .mocked(fetch)
    .mockResolvedValueOnce({ ok: true, json: async () => ({}) } as Response);
  await expect(fetchPolicy("stage", signal())).rejects.toThrow(
    "invalid-policy",
  );
  const c = new AbortController();
  c.abort();
  await expect(fetchPolicy("stage", c.signal)).rejects.toThrow(
    "invalid-policy",
  );
});
