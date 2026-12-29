import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let envMap: Record<string, string> = {
  RESEND_API_KEY: "re_test_key",
  RESEND_ATHLETES_AUDIENCE_ID: "aud_athletes",
  RESEND_COACHES_AUDIENCE_ID: "aud_coaches",
};

vi.mock("@persistence/api-utils/env", () => ({
  getEnv: vi.fn((name: string) => envMap[name] ?? ""),
}));

import {
  addContactToAudience,
  getResendApiKey,
  getResendAthletesAudienceId,
  getResendCoachesAudienceId,
  getResendUpdatesSegmentId,
  setMarketingContact,
  RESEND_FROM,
  RESEND_NOTIFICATION_TO,
  isRetryableEmailError,
  ResendNotConfiguredError,
  ResendSendError,
  sendEmail,
} from "./resendClient";

describe("env getters", () => {
  it("read their respective env vars", () => {
    expect(getResendApiKey()).toBe("re_test_key");
    expect(getResendAthletesAudienceId()).toBe("aud_athletes");
    expect(getResendCoachesAudienceId()).toBe("aud_coaches");
  });
});

describe("constants", () => {
  it("exposes the from address and notification inbox", () => {
    expect(RESEND_FROM).toContain("@evans-software-solutions.com");
    expect(RESEND_NOTIFICATION_TO).toBe("admin@evans-software-solutions.com");
  });
});

describe("addContactToAudience", () => {
  beforeEach(() => {
    envMap = {
      RESEND_API_KEY: "re_test_key",
      RESEND_ATHLETES_AUDIENCE_ID: "aud_athletes",
      RESEND_COACHES_AUDIENCE_ID: "aud_coaches",
    };
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubFetch(impl: () => Promise<Response> | Response) {
    const fetchMock = vi.fn(impl);
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("posts to the audience contacts endpoint with the bearer key", async () => {
    const fetchMock = stubFetch(
      () => new Response(JSON.stringify({ id: "c1" }), { status: 200 }),
    );

    await addContactToAudience("aud_athletes", {
      email: "a@example.com",
      firstName: "Ada",
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/audiences/aud_athletes/contacts");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe(
      "Bearer re_test_key",
    );
    expect(JSON.parse(init.body as string)).toEqual({
      email: "a@example.com",
      first_name: "Ada",
      unsubscribed: false,
    });
  });

  it("omits first_name/last_name when not provided", async () => {
    const fetchMock = stubFetch(
      () => new Response(JSON.stringify({}), { status: 201 }),
    );
    await addContactToAudience("aud_athletes", { email: "a@example.com" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(init.body as string)).toEqual({
      email: "a@example.com",
      unsubscribed: false,
    });
  });

  it("includes last_name when provided", async () => {
    const fetchMock = stubFetch(
      () => new Response(JSON.stringify({}), { status: 200 }),
    );
    await addContactToAudience("aud_athletes", {
      email: "a@example.com",
      firstName: "Ada",
      lastName: "Lovelace",
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(init.body as string)).toEqual({
      email: "a@example.com",
      first_name: "Ada",
      last_name: "Lovelace",
      unsubscribed: false,
    });
  });

  it("treats a 409 duplicate response as success", async () => {
    stubFetch(() => new Response(JSON.stringify({}), { status: 409 }));
    await expect(
      addContactToAudience("aud_athletes", { email: "a@example.com" }),
    ).resolves.toBeUndefined();
  });

  it("treats a 422 'already exists' response as success", async () => {
    stubFetch(
      () =>
        new Response(JSON.stringify({ message: "Contact already exists" }), {
          status: 422,
        }),
    );
    await expect(
      addContactToAudience("aud_athletes", { email: "a@example.com" }),
    ).resolves.toBeUndefined();
  });

  it("throws on a 422 that is not a duplicate", async () => {
    stubFetch(
      () =>
        new Response(JSON.stringify({ message: "Invalid email" }), {
          status: 422,
        }),
    );
    await expect(
      addContactToAudience("aud_athletes", { email: "a@example.com" }),
    ).rejects.toThrow(/Resend add-contact failed: 422/);
  });

  it("throws on other non-2xx responses", async () => {
    stubFetch(
      () => new Response("boom", { status: 500, statusText: "Server Error" }),
    );
    await expect(
      addContactToAudience("aud_athletes", { email: "a@example.com" }),
    ).rejects.toThrow(/Resend add-contact failed: 500/);
  });

  it("throws ResendNotConfiguredError when the API key is empty", async () => {
    envMap.RESEND_API_KEY = "";
    await expect(
      addContactToAudience("aud_athletes", { email: "a@example.com" }),
    ).rejects.toBeInstanceOf(ResendNotConfiguredError);
  });

  it("throws ResendNotConfiguredError when the audience id is empty", async () => {
    await expect(
      addContactToAudience("", { email: "a@example.com" }),
    ).rejects.toBeInstanceOf(ResendNotConfiguredError);
  });
});

describe("sendEmail", () => {
  beforeEach(() => {
    envMap = {
      RESEND_API_KEY: "re_test_key",
      RESEND_ATHLETES_AUDIENCE_ID: "aud_athletes",
      RESEND_COACHES_AUDIENCE_ID: "aud_coaches",
    };
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("posts to /emails with from/to/subject/text", async () => {
    const fetchMock = vi.fn(
      () => new Response(JSON.stringify({ id: "e1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendEmail({
      to: "admin@evans-software-solutions.com",
      subject: "New coach enquiry",
      text: "body",
    });

    const [url, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(init.body as string)).toEqual({
      from: RESEND_FROM,
      to: "admin@evans-software-solutions.com",
      subject: "New coach enquiry",
      text: "body",
    });
  });

  it("maps an optional reply-to address to Resend's wire field", async () => {
    const fetchMock = vi.fn(
      () => new Response(JSON.stringify({ id: "e1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendEmail({
      to: "buyer@example.com",
      subject: "Your founding access",
      text: "body",
      replyTo: "admin@evans-software-solutions.com",
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(init.body as string)).toMatchObject({
      reply_to: "admin@evans-software-solutions.com",
    });
  });

  it("passes an abort signal to fetch, and never sends it in the body (PER-201)", async () => {
    const fetchMock = vi.fn(
      () => new Response(JSON.stringify({ id: "e1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const signal = AbortSignal.timeout(10_000);

    await sendEmail({ to: "a@b.com", subject: "s", text: "t", signal });

    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(init.signal).toBe(signal);
    expect(JSON.parse(init.body as string)).not.toHaveProperty("signal");
  });

  it("sends an idempotency key as the Idempotency-Key header (PER-201)", async () => {
    const fetchMock = vi.fn(
      () => new Response(JSON.stringify({ id: "e1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendEmail({
      to: "a@b.com",
      subject: "s",
      text: "t",
      idempotencyKey: "coach-event/abc",
    });
    await sendEmail({ to: "a@b.com", subject: "s", text: "t" });

    const headers = (i: number) =>
      (fetchMock.mock.calls[i] as unknown as [string, RequestInit])[1]
        .headers as Record<string, string>;
    expect(headers(0)["Idempotency-Key"]).toBe("coach-event/abc");
    expect(headers(1)).not.toHaveProperty("Idempotency-Key");
    const body = JSON.parse(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(body).not.toHaveProperty("idempotencyKey");
  });

  it("throws on a non-2xx response", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () => new Response("boom", { status: 500, statusText: "Server Error" }),
      ),
    );
    await expect(
      sendEmail({ to: "a@b.com", subject: "s", text: "t" }),
    ).rejects.toThrow(/Resend send-email failed: 500/);
  });

  it("a refusal carries its status, and only one another try could fix is retryable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Response("bad", {
            status: 422,
            statusText: "Unprocessable Entity",
          }),
      ),
    );
    const err = await sendEmail({ to: "bob@gmail", subject: "s", text: "t" })
      .then(() => null)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ResendSendError);
    expect((err as ResendSendError).status).toBe(422);
    expect((err as Error).message).toBe(
      "Resend send-email failed: 422 Unprocessable Entity",
    );
    expect(isRetryableEmailError(err)).toBe(false);

    const refusal = (status: number) => new ResendSendError(status, "x");
    expect(isRetryableEmailError(refusal(409))).toBe(false);
    expect(isRetryableEmailError(refusal(401))).toBe(false);
    expect(isRetryableEmailError(refusal(408))).toBe(true);
    expect(isRetryableEmailError(refusal(429))).toBe(true);
    expect(isRetryableEmailError(refusal(503))).toBe(true);
    // No answer at all (timeout, network) is worth another try; no key isn't.
    expect(isRetryableEmailError(new Error("aborted"))).toBe(true);
    expect(isRetryableEmailError("timeout")).toBe(true);
    expect(isRetryableEmailError(new ResendNotConfiguredError())).toBe(false);
  });

  it("throws ResendNotConfiguredError when the API key is empty", async () => {
    envMap.RESEND_API_KEY = "";
    await expect(
      sendEmail({ to: "a@b.com", subject: "s", text: "t" }),
    ).rejects.toBeInstanceOf(ResendNotConfiguredError);
  });
});

it("sends HTML alongside the required plain-text alternative", async () => {
  envMap.RESEND_API_KEY = "test-key";
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValue(new Response("{}", { status: 200 }));
  await sendEmail({
    to: "a@b.com",
    subject: "Receipt",
    text: "Your access",
    html: "<p>Your access</p>",
  });
  const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body as string));
  expect(body).toMatchObject({
    text: "Your access",
    html: "<p>Your access</p>",
  });
  fetchMock.mockRestore();
});

describe("sendEmail sender and headers (PER-266)", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("uses another sender and extra headers when given", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail({
      to: "a@example.test",
      subject: "s",
      text: "t",
      from: "Persistence <updates@updates.example.test>",
      headers: { "List-Unsubscribe": "<https://example.test/u>" },
    });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe("Persistence <updates@updates.example.test>");
    expect(body.headers).toEqual({
      "List-Unsubscribe": "<https://example.test/u>",
    });
  });

  it("keeps the service sender and sends no headers otherwise", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await sendEmail({ to: "a@example.test", subject: "s", text: "t" });
    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    const body = JSON.parse(init.body as string);
    expect(body.from).toBe(RESEND_FROM);
    expect(body).not.toHaveProperty("headers");
  });
});

describe("setMarketingContact (PER-266)", () => {
  const EMAIL = "a+b@example.test";
  const CONTACT = `https://api.resend.com/contacts/${encodeURIComponent(EMAIL)}`;
  type Call = [string, RequestInit];
  /** Answers each request in turn. */
  function stubReplies(...replies: [number, string?][]) {
    const fetchMock = vi.fn(async () => {
      const [status, text] = replies.shift()!;
      return new Response(text ?? "{}", { status });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock.mock.calls as unknown as Call[];
  }
  const sent = (call: Call) => [
    call[1].method,
    call[0],
    call[1].body ? JSON.parse(call[1].body as string) : undefined,
  ];

  beforeEach(() => {
    envMap = {
      RESEND_API_KEY: "re_test_key",
      RESEND_ATHLETES_AUDIENCE_ID: "aud_athletes",
      RESEND_COACHES_AUDIENCE_ID: "aud_coaches",
    };
  });
  afterEach(() => vi.unstubAllGlobals());

  it("the updates list is the list the website waitlist already fills", () => {
    expect(getResendUpdatesSegmentId()).toBe("aud_athletes");
  });

  it("adds a new contact to the list, subscribed", async () => {
    const calls = stubReplies([201]);
    const signal = AbortSignal.timeout(1_000);
    await setMarketingContact(EMAIL, true, signal);
    expect(calls).toHaveLength(1);
    expect(sent(calls[0]!)).toEqual([
      "POST",
      "https://api.resend.com/contacts",
      { email: EMAIL, unsubscribed: false, segments: [{ id: "aud_athletes" }] },
    ]);
    expect(calls[0]![1].signal).toBe(signal);
    expect((calls[0]![1].headers as Record<string, string>).Authorization).toBe(
      "Bearer re_test_key",
    );
  });

  it.each([
    ["409", [409] as [number, string?]],
    [
      "422 already exists",
      [422, "Contact already exists"] as [number, string?],
    ],
  ])(
    "resubscribes a contact Resend already has (%s) and puts it on the list",
    async (_name, duplicate) => {
      const calls = stubReplies(duplicate, [200], [201]);
      await setMarketingContact(EMAIL, true);
      expect(calls.map(sent)).toEqual([
        expect.arrayContaining(["POST", "https://api.resend.com/contacts"]),
        ["PATCH", CONTACT, { unsubscribed: false }],
        ["POST", `${CONTACT}/segments/aud_athletes`, undefined],
      ]);
    },
  );

  it("a 422 it can't read is a failure, not an existing contact", async () => {
    const unreadable = new Response(null, { status: 422 });
    vi.spyOn(unreadable, "text").mockRejectedValue(new Error("stream gone"));
    const fetchMock = vi.fn(async () => unreadable);
    vi.stubGlobal("fetch", fetchMock);
    await expect(setMarketingContact(EMAIL, true)).rejects.toThrow("422");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("accepts a contact that is already on the list", async () => {
    stubReplies([409], [200], [409]);
    await expect(setMarketingContact(EMAIL, true)).resolves.toBeUndefined();
  });

  it("unsubscribes the contact, and is content when Resend has none", async () => {
    const calls = stubReplies([200], [404]);
    await setMarketingContact(EMAIL, false);
    await setMarketingContact(EMAIL, false);
    expect(calls.map(sent)).toEqual([
      ["PATCH", CONTACT, { unsubscribed: true }],
      ["PATCH", CONTACT, { unsubscribed: true }],
    ]);
  });

  it.each([
    ["create", true, [[500]], /create-contact failed: 500/],
    [
      "create, another 422",
      true,
      [[422, `invalid ${EMAIL}`]],
      /create-contact failed: 422/,
    ],
    ["resubscribe", true, [[409], [500]], /resubscribe-contact failed: 500/],
    ["add to list", true, [[409], [200], [500]], /add-to-segment failed: 500/],
    ["unsubscribe", false, [[503]], /unsubscribe-contact failed: 503/],
  ] as [string, boolean, [number, string?][], RegExp][])(
    "throws when Resend refuses the %s, without the address",
    async (_name, subscribed, replies, message) => {
      stubReplies(...replies);
      const err = await setMarketingContact(EMAIL, subscribed).catch((e) => e);
      expect(err).toBeInstanceOf(Error);
      expect(err.message).toMatch(message);
      expect(err.message).not.toContain("example.test");
    },
  );

  it("says so when Resend isn't configured, and calls nothing", async () => {
    const calls = stubReplies();
    envMap = { RESEND_API_KEY: "", RESEND_ATHLETES_AUDIENCE_ID: "aud" };
    await expect(setMarketingContact(EMAIL, true)).rejects.toBeInstanceOf(
      ResendNotConfiguredError,
    );
    envMap = { RESEND_API_KEY: "re_k", RESEND_ATHLETES_AUDIENCE_ID: "" };
    await expect(setMarketingContact(EMAIL, false)).rejects.toBeInstanceOf(
      ResendNotConfiguredError,
    );
    expect(calls).toHaveLength(0);
  });
});
