/**
 * PER-246: a refused request reads in the app's language, found by the
 * server's code. English keeps the server's own message.
 */

jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { apiUrl: "http://test.local" } } },
}));

/* eslint-disable import/first */
import "@persistence/i18n/mobile";
import { setCurrentLanguage } from "@persistence/i18n";
import {
  SSTApiAdapter,
  mapHttpErrorToApiError,
} from "@/adapters/api/sst-api.adapter";
/* eslint-enable import/first */

const globalScope = globalThis as unknown as { fetch: unknown };
const originalFetch = globalScope.fetch;

afterEach(() => {
  setCurrentLanguage("en");
  globalScope.fetch = originalFetch;
});

const answer = (status: number, body: unknown) => {
  globalScope.fetch = jest.fn(
    async () =>
      new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json" },
      }),
  );
};

const NOT_FOUND = { code: "goal_not_found", error: "Goal not found" };

describe("server errors in the app's language", () => {
  it("shows our own text for the code in German", () => {
    setCurrentLanguage("de");
    expect(mapHttpErrorToApiError(404, "", NOT_FOUND)).toEqual({
      kind: "api",
      code: "not_found",
      message: "Dieses Ziel wurde nicht gefunden.",
      status: 404,
    });
  });

  it("keeps the server's message in English", () => {
    expect(mapHttpErrorToApiError(404, "", NOT_FOUND).message).toBe(
      "Goal not found",
    );
  });

  it("falls back to the server's message for a code without text", () => {
    setCurrentLanguage("de");
    const body = { code: "not_shared", message: "Not shared" };
    expect(mapHttpErrorToApiError(403, "", body).message).toBe("Not shared");
  });

  it("keeps the domain code beside the translated message", async () => {
    setCurrentLanguage("de");
    answer(409, {
      code: "SAVED_GYM_NAME_TAKEN",
      message: "You already have a saved gym with that name",
    });
    const result = await new SSTApiAdapter().createSavedGym({
      name: "Gym",
      equipmentTypeIds: ["eq-1"],
    });
    expect(result).toMatchObject({
      ok: false,
      error: {
        loadoutCode: "SAVED_GYM_NAME_TAKEN",
        message: "Du hast bereits ein Studio mit diesem Namen.",
      },
    });
  });

  it("translates a refused resource share, which has its own shape", async () => {
    setCurrentLanguage("de");
    answer(422, {
      code: "invalid_resource",
      message: "That resource can't be saved",
    });
    const result = await new SSTApiAdapter().assignCoachResources(
      ["r-1"],
      ["c-1"],
    );
    expect(result).toEqual({
      ok: false,
      error: {
        kind: "other",
        message: "Dieses Material kann nicht gespeichert werden.",
      },
    });
  });
});
