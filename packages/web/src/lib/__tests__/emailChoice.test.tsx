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
  clearEmailChoice,
  readEmailChoice,
  saveEmailChoice,
  sendEmailChoice,
  showOnPayStep,
  type EmailStep,
  type EmailSurface,
} from "../emailChoice";
import { useEmailChoice } from "../useEmailChoice";

const token = async () => "at";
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
    saveEmailChoice("founding_checkout", { ticked, step: "account" });
    await sendEmailChoice("founding_checkout", token, "rugby");
    expect(fetcher).toHaveBeenCalledWith(
      "https://api.example.test/me/email-updates",
      expect.objectContaining({
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer at",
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
    saveEmailChoice("voucher_redeem", { ticked: false, step: "account" });
    await sendEmailChoice("voucher_redeem", token);
    expect(fetcher).not.toHaveBeenCalled();
    saveEmailChoice("voucher_redeem", { ticked: true, step: "account" });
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
    saveEmailChoice("blc_checkout", { ticked: false, step: "pay" });
    await Promise.all([
      sendEmailChoice("blc_checkout", token),
      sendEmailChoice("blc_checkout", token),
    ]);
    await sendEmailChoice("blc_checkout", token);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("drops an answer the server will never take", async () => {
    fetcher.mockResolvedValue(answered(409));
    saveEmailChoice("coach_sign_up", { ticked: false, step: "account" });
    await sendEmailChoice("coach_sign_up", token);
    expect(readEmailChoice("coach_sign_up")).toBeNull();
  });

  it.each([
    ["the network fails", () => Promise.reject(new TypeError("offline"))],
    ["the server fails", () => Promise.resolve(answered(503))],
  ])("keeps the answer, silently, when %s", async (_, reply) => {
    fetcher.mockImplementation(reply);
    saveEmailChoice("coach_sign_up", { ticked: true, step: "account" });
    await expect(
      sendEmailChoice("coach_sign_up", token),
    ).resolves.toBeUndefined();
    expect(readEmailChoice("coach_sign_up")?.ticked).toBe(true);
    // And a later confirmation can still deliver it.
    fetcher.mockResolvedValue(answered(200));
    await sendEmailChoice("coach_sign_up", token);
    expect(readEmailChoice("coach_sign_up")).toBeNull();
  });

  it("keeps the answer with no token or no API", async () => {
    saveEmailChoice("coach_sign_up", { ticked: false, step: "account" });
    await sendEmailChoice("coach_sign_up", async () => null);
    await sendEmailChoice("coach_sign_up", async () => {
      throw new Error("signed out");
    });
    vi.stubEnv("VITE_CORE_API_URL", "");
    await sendEmailChoice("coach_sign_up", token);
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
    clearEmailChoice("coach_sign_up");
    expect(showOnPayStep("coach_sign_up")).toBe(true);
    await expect(
      sendEmailChoice("coach_sign_up", token),
    ).resolves.toBeUndefined();
  });
});

describe("useEmailChoice", () => {
  const open = (step: EmailStep | null) =>
    renderHook((at: EmailStep | null) => useEmailChoice("blc_checkout", at), {
      initialProps: step,
    });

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
});
