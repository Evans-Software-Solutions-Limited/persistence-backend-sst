import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  EMAIL_SURFACES,
  APP_SURFACES,
} from "../../../../../../microservices/core/src/application/emailUpdates/surfaces";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { EMAIL_WORDING } from "@/domain/models/emailUpdates";
import { fail } from "@/shared/errors";
import {
  answerFor,
  dropPendingAnswer,
  hasPendingAnswer,
  holdEmailAnswer,
  lastKnownEmailOn,
  markAsked,
  promptSurface,
  rememberEmailOn,
  sendPendingAnswer,
  setSignedInEmail,
  wasAsked,
} from "../emailUpdates";

const store = new Map<string, string>();
const offline = fail({
  kind: "api" as const,
  code: "network" as const,
  message: "offline",
});
const EMAIL = "sam@example.com";

beforeEach(() => {
  store.clear();
  setSignedInEmail(EMAIL);
  jest
    .mocked(AsyncStorage.getItem)
    .mockReset()
    .mockImplementation(async (key) => store.get(key) ?? null);
  jest
    .mocked(AsyncStorage.setItem)
    .mockReset()
    .mockImplementation(async (key, value) => {
      store.set(key, value);
    });
  jest
    .mocked(AsyncStorage.removeItem)
    .mockReset()
    .mockImplementation(async (key) => {
      store.delete(key);
    });
});

describe("wording versions", () => {
  it("are the ones the server records for each app surface", () => {
    expect(Object.keys(EMAIL_WORDING)).toEqual([...APP_SURFACES]);
    for (const surface of APP_SURFACES) {
      expect(EMAIL_WORDING[surface]).toBe(EMAIL_SURFACES[surface].wording);
    }
  });
});

describe("promptSurface", () => {
  it("asks people who joined before as existing users", () => {
    expect(promptSurface("2026-03-01T10:00:00Z")).toBe("app_prompt_existing");
  });

  it("asks newer accounts, and unreadable dates, as new ones", () => {
    expect(promptSurface("2027-02-01T10:00:00Z")).toBe("app_prompt_new");
    expect(promptSurface("not a date")).toBe("app_prompt_new");
  });
});

describe("sendPendingAnswer", () => {
  it("does nothing with no answer waiting", async () => {
    const api = new InMemoryApiAdapter();
    await sendPendingAnswer(api, EMAIL);
    expect(api.emailAnswers).toEqual([]);
  });

  it("sends a yes with its surface and wording, whatever the address's case", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(" Sam@Example.com ", answerFor(true, "app_sign_up"));

    await sendPendingAnswer(api, EMAIL);

    expect(api.emailAnswers).toEqual([
      { wants: true, surface: "app_sign_up", wording: "box-1" },
    ]);
    expect(await hasPendingAnswer(EMAIL)).toBe(false);
  });

  it("never sends one account's answer once another has signed in", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));
    setSignedInEmail("alex@example.com");

    await sendPendingAnswer(api, EMAIL);

    expect(api.emailAnswers).toEqual([]);
    // Still there for when its own account is back.
    expect(await hasPendingAnswer(EMAIL)).toBe(true);
    setSignedInEmail(EMAIL);
    await sendPendingAnswer(api, EMAIL);
    expect(api.emailAnswers).toHaveLength(1);
  });

  it("holds a queued send when the account changes while the first is out", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));
    let lose: () => void = () => undefined;
    const put = jest.spyOn(api, "setEmailUpdates").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          lose = () => resolve(offline);
        }),
    );

    const first = sendPendingAnswer(api, EMAIL);
    const second = sendPendingAnswer(api, EMAIL);
    await new Promise((resolve) => setTimeout(resolve, 0));
    // Sam signs out and Alex signs in before the first request times out.
    setSignedInEmail("alex@example.com");
    lose();
    await Promise.all([first, second]);

    expect(put).toHaveBeenCalledTimes(1);
    expect(await hasPendingAnswer(EMAIL)).toBe(true);
  });

  it("doesn't send a no when the account changed while it checked the record", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, answerFor(false, "app_sign_up"));
    const get = api.getEmailUpdates.bind(api);
    jest.spyOn(api, "getEmailUpdates").mockImplementationOnce(async () => {
      setSignedInEmail("alex@example.com");
      return get();
    });

    await sendPendingAnswer(api, EMAIL);

    expect(api.emailAnswers).toEqual([]);
    expect(await hasPendingAnswer(EMAIL)).toBe(true);
  });

  it("keeps the answer if the account changed while it was being saved", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));
    const put = api.setEmailUpdates.bind(api);
    jest.spyOn(api, "setEmailUpdates").mockImplementationOnce(async (input) => {
      setSignedInEmail("alex@example.com");
      return put(input);
    });

    await sendPendingAnswer(api, EMAIL);

    expect(await hasPendingAnswer(EMAIL)).toBe(true);
  });

  it("drops an answer given under wording the app no longer shows", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, {
      wants: true,
      surface: "app_sign_up",
      wording: "box-0",
    });

    await sendPendingAnswer(api, EMAIL);

    // Never sent, and no longer in the way of being asked again.
    expect(api.emailAnswers).toEqual([]);
    expect(await hasPendingAnswer(EMAIL)).toBe(false);
  });

  it("keeps the answer when the server refuses or can't be reached", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "setEmailUpdates").mockResolvedValue(offline);
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));

    await sendPendingAnswer(api, EMAIL);

    expect(await hasPendingAnswer(EMAIL)).toBe(true);
  });

  it("sends a no only when there is no answer yet", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, answerFor(false, "app_sign_up"));
    await sendPendingAnswer(api, EMAIL);
    expect(api.emailAnswers).toEqual([
      { wants: false, surface: "app_sign_up", wording: "box-1" },
    ]);
  });

  it("never lets an unticked box undo a yes given elsewhere", async () => {
    const api = new InMemoryApiAdapter();
    api.emailUpdates = { status: "on", basis: "consent", answeredAt: null };
    await holdEmailAnswer(EMAIL, answerFor(false, "app_sign_up"));

    await sendPendingAnswer(api, EMAIL);

    expect(api.emailAnswers).toEqual([]);
    expect(await hasPendingAnswer(EMAIL)).toBe(false);
  });

  it("keeps a no while it can't tell what is on record", async () => {
    const api = new InMemoryApiAdapter();
    jest.spyOn(api, "getEmailUpdates").mockResolvedValue(offline);
    await holdEmailAnswer(EMAIL, answerFor(false, "app_prompt_new"));

    await sendPendingAnswer(api, EMAIL);

    expect(api.emailAnswers).toEqual([]);
    expect(await hasPendingAnswer(EMAIL)).toBe(true);
  });

  it("keeps a newer answer given while the older one was on its way", async () => {
    const api = new InMemoryApiAdapter();
    const send = api.setEmailUpdates.bind(api);
    jest.spyOn(api, "setEmailUpdates").mockImplementation(async (input) => {
      await holdEmailAnswer(EMAIL, answerFor(false, "app_prompt_new"));
      return send(input);
    });
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));

    await sendPendingAnswer(api, EMAIL);

    expect(await hasPendingAnswer(EMAIL)).toBe(true);
  });

  it.each(["{oops", "null", '{"wants":"yes"}'])(
    "throws away an unreadable record (%s)",
    async (raw) => {
      const api = new InMemoryApiAdapter();
      store.set(`persistence.email-updates.pending.v1:${EMAIL}`, raw);
      await sendPendingAnswer(api, EMAIL);
      expect(api.emailAnswers).toEqual([]);
      expect(await hasPendingAnswer(EMAIL)).toBe(false);
    },
  );

  it("never throws, and sends again the next time", async () => {
    const api = new InMemoryApiAdapter();
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));
    jest.spyOn(api, "setEmailUpdates").mockRejectedValueOnce(new Error("boom"));

    await expect(sendPendingAnswer(api, EMAIL)).resolves.toBeUndefined();
    await sendPendingAnswer(api, EMAIL);

    expect(api.emailAnswers).toHaveLength(1);
  });
});

describe("holdEmailAnswer", () => {
  it("can put back what was there before", async () => {
    await holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up"));
    const undo = await holdEmailAnswer(EMAIL, answerFor(false, "app_sign_up"));
    await undo();
    expect([...store.values()][0]).toContain('"wants":true');
    await dropPendingAnswer(EMAIL);
    expect(await hasPendingAnswer(EMAIL)).toBe(false);
  });

  it("survives a phone that can't store", async () => {
    jest.mocked(AsyncStorage.setItem).mockRejectedValue(new Error("full"));
    jest.mocked(AsyncStorage.getItem).mockRejectedValue(new Error("gone"));
    await expect(
      holdEmailAnswer(EMAIL, answerFor(true, "app_sign_up")),
    ).resolves.toBeInstanceOf(Function);
    await expect(hasPendingAnswer(EMAIL)).resolves.toBe(false);
  });
});

describe("what this phone remembers about an account", () => {
  it("records that the question was asked, per account", async () => {
    expect(await wasAsked("u1")).toBe(false);
    await markAsked("u1");
    expect(await wasAsked("u1")).toBe(true);
    expect(await wasAsked("u2")).toBe(false);
  });

  it("counts an unreadable record as asked", async () => {
    jest.mocked(AsyncStorage.getItem).mockRejectedValue(new Error("gone"));
    expect(await wasAsked("u1")).toBe(true);
  });

  it("keeps the switch's last known position", async () => {
    expect(await lastKnownEmailOn("u1")).toBeNull();
    await rememberEmailOn("u1", true);
    expect(await lastKnownEmailOn("u1")).toBe(true);
    await rememberEmailOn("u1", false);
    expect(await lastKnownEmailOn("u1")).toBe(false);
  });
});
