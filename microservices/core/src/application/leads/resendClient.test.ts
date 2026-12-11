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
