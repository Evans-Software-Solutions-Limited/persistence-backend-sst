import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import account from "../../../../i18n/catalogues/en/account.json";
import accountDe from "../../../../i18n/catalogues/de/account.json";
import marketing from "../../../../i18n/catalogues/en/marketing.json";
import marketingDe from "../../../../i18n/catalogues/de/marketing.json";
import webCoachTools from "../../../../i18n/catalogues/en/webCoachTools.json";
import { EMAIL_SURFACES } from "../../../../../microservices/core/src/application/emailUpdates/surfaces";
import { BLC_COPY } from "@/marketing/blc/blcOffer";
import { FOUNDING_COPY } from "@/marketing/foundingOffer";
import {
  EMAIL_WORDING,
  RETRY_DELAYS_MS,
  accountIdOf,
  claimEmailChoice,
  clearAllEmailChoices,
  clearEmailChoice,
  discardUnclaimedEmailChoice,
  foundingCampaign,
  readEmailChoice,
  saveEmailChoice,
  sendEmailChoice,
  showOnPayStep,
  signInFromForm,
  type EmailStep,
  type EmailSurface,
} from "../emailChoice";
import { useEmailChoice } from "../useEmailChoice";
import { tokenFor } from "@/test-utils";

const AT = tokenFor("user-a");
const token = async () => AT;
/** A stored answer that is already user-a's. */
const save = (
  surface: EmailSurface,
  choice: { ticked: boolean; step: EmailStep },
) => saveEmailChoice(surface, { ...choice, account: "user-a" });
/** Send, and let every retry happen. */
async function sendThrough(...args: Parameters<typeof sendEmailChoice>) {
  vi.useFakeTimers();
  const sending = sendEmailChoice(...args);
  await vi.advanceTimersByTimeAsync(60_000);
  await sending;
  vi.useRealTimers();
}
const fetcher = vi.fn();
const answered = (status: number) => new Response("{}", { status });
const sent = () =>
  fetcher.mock.calls.map(([, init]) =>
    JSON.parse((init as RequestInit).body as string),
  );

beforeEach(() => {
  sessionStorage.clear();
  fetcher.mockReset().mockResolvedValue(answered(200));
  vi.stubGlobal("fetch", fetcher);
  vi.stubEnv("VITE_CORE_API_URL", "https://api.example.test/");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("wording", () => {
  it("is the version the server records for each surface", () => {
    for (const [surface, wording] of Object.entries(EMAIL_WORDING)) {
      expect(wording).toBe(EMAIL_SURFACES[surface as EmailSurface].wording);
    }
  });

  it("is the same opt-out sentence on every paid sign-up", () => {
    for (const copy of [BLC_COPY, FOUNDING_COPY]) {
      expect(copy.emailLine).toBe(webCoachTools.join.emailLine);
      expect(copy.noEmails).toBe(webCoachTools.join.noEmails);
    }
  });

  it("asks a voucher redeemer what the app's sign-up box asks", () => {
    expect(marketing.redeem.emailUpdatesBox).toBe(
      account.emailUpdates.signUpBox,
    );
    expect(marketingDe.redeem.emailUpdatesBox).toBe(
      accountDe.emailUpdates.signUpBox,
    );
  });
});

describe("sendEmailChoice", () => {
  it.each([
    [false, true],
    [true, false],
  ])("sends ticked=%s on a paid sign-up as wants=%s", async (ticked, wants) => {
    save("founding_checkout", { ticked, step: "account" });
    await sendEmailChoice("founding_checkout", token, "rugby");
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.example.test/me/email-updates",
      expect.objectContaining({
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${AT}`,
        },
      }),
    );
    expect(sent()).toEqual([
      {
        wants,
        surface: "founding_checkout",
        wording: "soft-opt-in-1",
        campaign: "rugby",
      },
    ]);
    expect(readEmailChoice("founding_checkout")).toBeNull();
  });

  it("sends a ticked voucher box as a yes, and nothing when unticked", async () => {
    save("voucher_redeem", { ticked: false, step: "account" });
    await sendEmailChoice("voucher_redeem", token);
    expect(fetcher).not.toHaveBeenCalled();
    save("voucher_redeem", { ticked: true, step: "account" });
    await sendEmailChoice("voucher_redeem", token);
    expect(sent()).toEqual([
      { wants: true, surface: "voucher_redeem", wording: "box-1" },
    ]);
  });

  it("sends nothing to someone who was never shown the box", async () => {
    await sendEmailChoice("coach_sign_up", token);
    sessionStorage.setItem("persistence.email-choice.coach_sign_up", "{oops");
    await sendEmailChoice("coach_sign_up", token);
    sessionStorage.setItem("persistence.email-choice.coach_sign_up", "{}");
    await sendEmailChoice("coach_sign_up", token);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends once for two confirmations at the same time", async () => {
    save("blc_checkout", { ticked: false, step: "pay" });
    await Promise.all([
      sendEmailChoice("blc_checkout", token),
      sendEmailChoice("blc_checkout", token),
    ]);
    await sendEmailChoice("blc_checkout", token);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each([200, 400, 401, 403, 409, 422])(
    "is finished with the answer after a %s",
    async (status) => {
      fetcher.mockResolvedValue(answered(status));
      save("coach_sign_up", { ticked: false, step: "account" });
      await sendThrough("coach_sign_up", token);
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(readEmailChoice("coach_sign_up")).toBeNull();
    },
  );

  it.each([
    ["the network fails", () => Promise.reject(new TypeError("offline"))],
    ["the server fails", () => Promise.resolve(answered(500))],
    ["the server is busy", () => Promise.resolve(answered(429))],
  ])("tries again when %s, then keeps the answer", async (_, reply) => {
    vi.useFakeTimers();
    fetcher.mockImplementation(reply);
    save("coach_sign_up", { ticked: true, step: "account" });
    const done = sendEmailChoice("coach_sign_up", token);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(1);
    for (const [i, delay] of RETRY_DELAYS_MS.entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(fetcher).toHaveBeenCalledTimes(i + 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetcher).toHaveBeenCalledTimes(i + 2);
    }
    await expect(done).resolves.toBeUndefined();
    expect(readEmailChoice("coach_sign_up")?.ticked).toBe(true);
    for (const [, init] of fetcher.mock.calls)
      expect((init as RequestInit).keepalive).toBe(true);
    // And a later confirmation can still deliver it.
    fetcher.mockResolvedValue(answered(200));
    await sendEmailChoice("coach_sign_up", token);
    expect(readEmailChoice("coach_sign_up")).toBeNull();
  });

  it("delivers a ticked box on a retry", async () => {
    fetcher.mockResolvedValueOnce(answered(500));
    save("coach_sign_up", { ticked: true, step: "account" });
    await sendThrough("coach_sign_up", token);
    expect(sent().map((body) => body.wants)).toEqual([false, false]);
    expect(readEmailChoice("coach_sign_up")).toBeNull();
  });

  it("stops retrying when another account signs in", async () => {
    let current = AT;
    fetcher.mockImplementation(async () => {
      current = tokenFor("user-b");
      return answered(500);
    });
    save("coach_sign_up", { ticked: true, step: "account" });
    await sendThrough("coach_sign_up", async () => current);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("stops retrying once signing out has forgotten the answer", async () => {
    fetcher.mockImplementation(async () => {
      clearAllEmailChoices();
      return answered(500);
    });
    save("coach_sign_up", { ticked: true, step: "account" });
    await sendThrough("coach_sign_up", token);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("is not held up, or cleared, by another account's send in flight", async () => {
    let reply!: (response: Response) => void;
    fetcher.mockReturnValueOnce(new Promise((resolve) => (reply = resolve)));
    save("coach_sign_up", { ticked: false, step: "account" });
    const first = sendEmailChoice("coach_sign_up", token);
    await vi.waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));

    saveEmailChoice("coach_sign_up", {
      ticked: true,
      step: "pay",
      account: "user-b",
    });
    fetcher.mockResolvedValueOnce(answered(503));
    vi.useFakeTimers();
    const second = sendEmailChoice("coach_sign_up", async () =>
      tokenFor("user-b"),
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);

    // A's reply lands late and leaves B's answer alone.
    reply(answered(200));
    await first;
    expect(readEmailChoice("coach_sign_up")?.account).toBe("user-b");
    await vi.advanceTimersByTimeAsync(RETRY_DELAYS_MS[0]!);
    await second;
    expect(readEmailChoice("coach_sign_up")).toBeNull();
  });

  it("never sends one account's answer with another's token", async () => {
    save("founding_checkout", { ticked: true, step: "account" });
    await sendThrough("founding_checkout", async () => tokenFor("user-b"));
    expect(fetcher).not.toHaveBeenCalled();
    expect(readEmailChoice("founding_checkout")).toBeNull();
  });

  it("never sends the next person's answer from a retry begun signed out", async () => {
    let current: string | null = null;
    save("voucher_redeem", { ticked: true, step: "account" });
    vi.useFakeTimers();
    const retrying = sendEmailChoice("voucher_redeem", async () => {
      if (!current) throw new Error("refresh failed");
      return current;
    });
    await vi.advanceTimersByTimeAsync(0);
    // A logs out; B signs in and ticks, but has redeemed nothing.
    clearAllEmailChoices();
    current = tokenFor("user-b");
    saveEmailChoice("voucher_redeem", {
      ticked: true,
      step: "pay",
      account: "user-b",
    });
    await vi.advanceTimersByTimeAsync(20_000);
    await retrying;
    expect(fetcher).not.toHaveBeenCalled();
    expect(readEmailChoice("voucher_redeem")?.account).toBe("user-b");
  });

  it("sends nothing that no signed-in account has claimed", async () => {
    saveEmailChoice("founding_checkout", { ticked: true, step: "account" });
    await sendThrough("founding_checkout", token);
    expect(fetcher).not.toHaveBeenCalled();
    expect(readEmailChoice("founding_checkout")).not.toBeNull();
  });

  it("keeps the answer with no token or no API", async () => {
    save("coach_sign_up", { ticked: false, step: "account" });
    await sendThrough("coach_sign_up", async () => null);
    await sendThrough("coach_sign_up", async () => "not-a-token");
    await sendThrough("coach_sign_up", async () => {
      throw new Error("signed out");
    });
    vi.stubEnv("VITE_CORE_API_URL", "");
    await sendThrough("coach_sign_up", token);
    expect(fetcher).not.toHaveBeenCalled();
    expect(readEmailChoice("coach_sign_up")).not.toBeNull();
  });

  it("never throws when storage is locked down", async () => {
    const refuse = () => {
      throw new Error("denied");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(refuse);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(refuse);
    saveEmailChoice("coach_sign_up", { ticked: true, step: "pay" });
    clearAllEmailChoices();
    clearEmailChoice("coach_sign_up");
    claimEmailChoice("coach_sign_up", "user-a");
    expect(foundingCampaign()).toBeUndefined();
    expect(showOnPayStep("coach_sign_up")).toBe(true);
    await expect(
      sendEmailChoice("coach_sign_up", token),
    ).resolves.toBeUndefined();
  });
});

describe("whose answer it is", () => {
  it("is the token's sub", () => {
    expect(accountIdOf(AT)).toBe("user-a");
    expect(accountIdOf("at")).toBeUndefined();
    expect(accountIdOf(undefined)).toBeUndefined();
  });

  it("is claimed by the first account and forgotten for another", () => {
    saveEmailChoice("blc_checkout", {
      ticked: true,
      step: "account",
      submitted: true,
    });
    claimEmailChoice("blc_checkout", "user-a");
    expect(readEmailChoice("blc_checkout")?.account).toBe("user-a");
    expect(readEmailChoice("blc_checkout", "user-b")).toBeNull();
    expect(showOnPayStep("blc_checkout", "user-b")).toBe(true);
    expect(showOnPayStep("blc_checkout", "user-a")).toBe(false);
    claimEmailChoice("blc_checkout", "user-b");
    expect(readEmailChoice("blc_checkout")).toBeNull();
  });

  it("is nobody's until its own form's sign-in marks it", () => {
    saveEmailChoice("blc_checkout", { ticked: true, step: "account" });
    expect(readEmailChoice("blc_checkout", "user-a")).toBeNull();
    expect(showOnPayStep("blc_checkout", "user-a")).toBe(true);
    expect(claimEmailChoice("blc_checkout", "user-a")).toBe(true);
    expect(readEmailChoice("blc_checkout")).toBeNull();
  });

  it("keeps the mark only while that sign-in can still finish", async () => {
    const stored = () => readEmailChoice("blc_checkout");
    saveEmailChoice("blc_checkout", { ticked: true, step: "account" });
    // Another surface's unclaimed answer is not what was signed in from.
    saveEmailChoice("founding_checkout", { ticked: true, step: "account" });
    await signInFromForm("blc_checkout", async () => {});
    expect(stored()?.submitted).toBe(true);
    expect(readEmailChoice("founding_checkout")).toBeNull();

    const failed = () => Promise.reject(new Error("no"));
    await expect(
      signInFromForm("blc_checkout", failed, () => true),
    ).rejects.toThrow("no");
    expect(stored()?.submitted).toBe(true);
    await expect(signInFromForm("blc_checkout", failed)).rejects.toThrow("no");
    expect(stored()).toEqual({ ticked: true, step: "account" });
  });

  it("is left alone by an unclaimed discard once stamped", () => {
    save("blc_checkout", { ticked: true, step: "account" });
    discardUnclaimedEmailChoice("blc_checkout");
    expect(readEmailChoice("blc_checkout")?.account).toBe("user-a");
  });

  it("reads the founding campaign", () => {
    expect(foundingCampaign()).toBeUndefined();
    sessionStorage.setItem("persistence.founding.campaign", "rugby");
    expect(foundingCampaign()).toBe("rugby");
  });
});

describe("useEmailChoice", () => {
  let account: string | undefined;
  beforeEach(() => {
    account = undefined;
  });
  const open = (step: EmailStep | null) =>
    renderHook(
      (at: EmailStep | null) => useEmailChoice("blc_checkout", at, account),
      {
        initialProps: step,
      },
    );

  it("stores nothing until the box is shown, then unticked", () => {
    const hook = open(null);
    expect(hook.result.current.show).toBe(false);
    expect(readEmailChoice("blc_checkout")).toBeNull();
    hook.rerender("account");
    expect(hook.result.current).toMatchObject({ show: true, ticked: false });
    expect(readEmailChoice("blc_checkout")).toEqual({
      ticked: false,
      step: "account",
    });
  });

  it("does not ask again on the pay step", () => {
    const hook = open("account");
    act(() => hook.result.current.setTicked(true));
    hook.rerender("pay");
    expect(hook.result.current.show).toBe(false);
    expect(readEmailChoice("blc_checkout")?.ticked).toBe(true);
  });

  it("keeps asking on the pay step it was first shown on, reload included", () => {
    account = "user-a";
    const first = open("pay");
    act(() => first.result.current.setTicked(true));
    expect(first.result.current.show).toBe(true);
    first.unmount();
    expect(open("pay").result.current).toMatchObject({
      show: true,
      ticked: true,
    });
  });

  it("forgets the answer when the account changes", () => {
    const hook = open("pay");
    act(() => hook.result.current.setTicked(true));
    act(() => {
      hook.result.current.reset();
      hook.rerender(null);
    });
    expect(readEmailChoice("blc_checkout")).toBeNull();
    expect(hook.result.current.ticked).toBe(false);
  });

  it("never shows a tick whose stored answer was cleared elsewhere", () => {
    // Ticked on the account form and signed in from it, so the pay step
    // hides the box.
    saveEmailChoice("voucher_redeem", {
      ticked: true,
      step: "account",
      account: "user-a",
    });
    account = "user-a";
    const hook = renderHook(
      (at: EmailStep | null) => useEmailChoice("voucher_redeem", at, account),
      { initialProps: "pay" as EmailStep | null },
    );
    expect(hook.result.current).toMatchObject({ show: false, ticked: true });

    // The session ends there: signing out forgets the answer.
    clearEmailChoice("voucher_redeem");
    act(() => hook.rerender("pay"));

    expect(hook.result.current).toMatchObject({ show: true, ticked: false });
    expect(readEmailChoice("voucher_redeem")).toEqual({
      ticked: false,
      step: "pay",
      account: "user-a",
    });
  });

  it("unticks and asks again when another account is on the pay step", () => {
    account = "user-a";
    const hook = open("pay");
    act(() => hook.result.current.setTicked(true));
    account = "user-b";
    act(() => hook.rerender("pay"));
    expect(hook.result.current).toMatchObject({ show: true, ticked: false });
    expect(readEmailChoice("blc_checkout")).toEqual({
      ticked: false,
      step: "pay",
      account: "user-b",
    });
  });

  it("gives an account-form answer to whoever signs in from it", async () => {
    const hook = open("account");
    act(() => hook.result.current.setTicked(true));
    await signInFromForm("blc_checkout", async () => {});
    account = "user-a";
    hook.rerender(null);
    expect(readEmailChoice("blc_checkout")).toEqual({
      ticked: true,
      step: "account",
      account: "user-a",
    });
  });

  it("never shows the account form a stamped tick, nor overwrites it", () => {
    save("blc_checkout", { ticked: true, step: "account" });
    const hook = open("account");
    expect(hook.result.current.ticked).toBe(false);
    expect(readEmailChoice("blc_checkout")?.ticked).toBe(true);
    // Using the box is what replaces it.
    act(() => hook.result.current.setTicked(false));
    expect(readEmailChoice("blc_checkout")).toEqual({
      ticked: false,
      step: "account",
    });
  });

  it("restores an unstamped tick only once a sign-in was started", async () => {
    saveEmailChoice("blc_checkout", { ticked: true, step: "account" });
    const next = open("account");
    expect(next.result.current.ticked).toBe(false);
    act(() => next.result.current.setTicked(true));
    await signInFromForm("blc_checkout", async () => {});
    next.unmount();
    expect(open("account").result.current.ticked).toBe(true);
    expect(readEmailChoice("blc_checkout")?.submitted).toBe(true);
  });
});
