import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let envMap: Record<string, string> = {
  RESEND_API_KEY: "re_test_key",
  RESEND_ATHLETES_AUDIENCE_ID: "aud_athletes",
  RESEND_COACHES_AUDIENCE_ID: "aud_coaches",
};

vi.mock("@persistence/api-utils/env", () => ({
  getEnv: vi.fn((name: string) => envMap[name] ?? ""),
  getEnvOrDefault: vi.fn(
    (name: string, fallback: string) => envMap[name] ?? fallback,
  ),
}));

import {
  addContactToAudience,
  getResendApiKey,
  getResendAthletesAudienceId,
  getResendCoachesAudienceId,
  getResendUpdatesSegmentId,
  getMarketingContact,
  getResendWebhookSecret,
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

  it("maps an optional send time to Resend's wire field", async () => {
    const fetchMock = vi.fn(
      () => new Response(JSON.stringify({ id: "e1" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await sendEmail({
      to: "buyer@example.com",
      subject: "Hello",
      text: "body",
      scheduledAt: "2026-12-31T16:00:00.000Z",
    });

    const [, init] = fetchMock.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(init.body as string)).toMatchObject({
      scheduled_at: "2026-12-31T16:00:00.000Z",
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
  /** Resend's answer for a contact it holds. */
  const HELD = (unsubscribed: boolean) =>
    JSON.stringify({ id: "c1", unsubscribed });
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

  it("looks first, then adds a new contact to the list, subscribed", async () => {
    const calls = stubReplies([404], [201]);
    const signal = AbortSignal.timeout(1_000);
    expect(await setMarketingContact(EMAIL, true, signal)).toBe("done");
    for (const call of calls) {
      expect(call[1].signal).toBe(signal);
      expect((call[1].headers as Record<string, string>).Authorization).toBe(
        "Bearer re_test_key",
      );
    }
    expect(calls.map(sent)).toEqual([
      ["GET", CONTACT, undefined],
      [
        "POST",
        "https://api.resend.com/contacts",
        {
          email: EMAIL,
          unsubscribed: false,
          segments: [{ id: "aud_athletes" }],
        },
      ],
    ]);
  });

  it("puts a contact Resend already has on the list, and leaves its flag alone", async () => {
    const calls = stubReplies([200, HELD(false)], [201]);
    expect(await setMarketingContact(EMAIL, true)).toBe("done");
    expect(calls.map(sent)).toEqual([
      ["GET", CONTACT, undefined],
      ["POST", `${CONTACT}/segments/aud_athletes`, undefined],
    ]);
  });

  it("never clears an unsubscribe held at Resend for a yes nobody proved", async () => {
    // A coach enquirer, say, who used the link in a Broadcast, and whose
    // address someone then typed into the public form. Nothing is written.
    for (const options of [undefined, {}, { mayClearUnsubscribe: false }]) {
      const calls = stubReplies([200, HELD(true)]);
      expect(await setMarketingContact(EMAIL, true, undefined, options)).toBe(
        "unsubscribed_at_resend",
      );
      expect(calls.map((call) => call[1].method)).toEqual(["GET"]);
    }
  });

  it("clears it for a yes the person proved is theirs, last of all", async () => {
    const calls = stubReplies([200, HELD(true)], [201], [200]);
    expect(
      await setMarketingContact(EMAIL, true, undefined, {
        mayClearUnsubscribe: true,
      }),
    ).toBe("done");
    expect(calls.map(sent)).toEqual([
      ["GET", CONTACT, undefined],
      ["POST", `${CONTACT}/segments/aud_athletes`, undefined],
      ["PATCH", CONTACT, { unsubscribed: false }],
    ]);
  });

  it("accepts a contact that is already on the list", async () => {
    stubReplies([200, HELD(false)], [409]);
    await expect(setMarketingContact(EMAIL, true)).resolves.toBe("done");
    stubReplies([200, HELD(false)], [422, "Contact already exists in segment"]);
    await expect(setMarketingContact(EMAIL, true)).resolves.toBe("done");
  });

  it("a 422 it can't read is a failure, not a contact already on the list", async () => {
    const unreadable = new Response(null, { status: 422 });
    vi.spyOn(unreadable, "text").mockRejectedValue(new Error("stream gone"));
    const replies = [new Response(HELD(false), { status: 200 }), unreadable];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => replies.shift()!),
    );
    await expect(setMarketingContact(EMAIL, true)).rejects.toThrow("422");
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
    ["look-up", true, [[500]], /get-contact failed: 500/],
    ["look-up (unreadable)", true, [[200, "{}"]], /get-contact failed/],
    ["create", true, [[404], [500]], /create-contact failed: 500/],
    [
      "create, made since we looked",
      true,
      [[404], [409, `exists ${EMAIL}`]],
      /create-contact failed: 409/,
    ],
    [
      "add to list",
      true,
      [[200, HELD(false)], [500]],
      /add-to-segment failed: 500/,
    ],
    [
      "resubscribe",
      true,
      [[200, HELD(true)], [201], [500]],
      /resubscribe-contact failed: 500/,
    ],
    ["unsubscribe", false, [[503]], /unsubscribe-contact failed: 503/],
  ] as [string, boolean, [number, string?][], RegExp][])(
    "throws when Resend refuses the %s, without the address",
    async (_name, subscribed, replies, message) => {
      stubReplies(...replies);
      const err = await setMarketingContact(EMAIL, subscribed, undefined, {
        mayClearUnsubscribe: true,
      }).catch((e) => e);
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

describe("getMarketingContact (PER-266)", () => {
  const EMAIL = "a+b@example.test";
  function stubReply(status: number, text = "{}") {
    const fetchMock = vi.fn(async () => new Response(text, { status }));
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock.mock.calls as unknown as [string, RequestInit][];
  }

  beforeEach(() => {
    envMap = {
      RESEND_API_KEY: "re_test_key",
      RESEND_ATHLETES_AUDIENCE_ID: "aud_athletes",
    };
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each([true, false])(
    "reads whether the contact is unsubscribed (%s)",
    async (unsubscribed) => {
      const calls = stubReply(200, JSON.stringify({ id: "c1", unsubscribed }));
      expect(await getMarketingContact(EMAIL)).toEqual({ unsubscribed });
      expect(calls).toHaveLength(1);
      expect(calls[0]![0]).toBe(
        `https://api.resend.com/contacts/${encodeURIComponent(EMAIL)}`,
      );
      expect(calls[0]![1].method).toBe("GET");
      expect(calls[0]![1].body).toBeUndefined();
    },
  );

  it("answers null for an address Resend has no contact for", async () => {
    stubReply(404, '{"name":"not_found"}');
    expect(await getMarketingContact(EMAIL)).toBeNull();
  });

  it.each([
    ["Resend refuses", 500, "{}", "Resend get-contact failed: 500"],
    ["the answer has no unsubscribed flag", 200, '{"id":"c1"}', "unreadable"],
    ["the answer isn't JSON", 200, "<html>", "unreadable"],
  ])("throws when %s, without the address", async (_n, status, text, said) => {
    stubReply(status, text);
    const failure = await getMarketingContact(EMAIL).catch((e: Error) => e);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toContain(said);
    expect((failure as Error).message).not.toContain("example.test");
  });

  it("asks nothing when Resend isn't configured", async () => {
    envMap = {};
    const calls = stubReply(200);
    await expect(getMarketingContact(EMAIL)).rejects.toBeInstanceOf(
      ResendNotConfiguredError,
    );
    expect(calls).toHaveLength(0);
  });

  it("the webhook secret is empty until it is set", () => {
    expect(getResendWebhookSecret()).toBe("");
    envMap = { RESEND_WEBHOOK_SECRET: "whsec_abc" };
    expect(getResendWebhookSecret()).toBe("whsec_abc");
  });
});
