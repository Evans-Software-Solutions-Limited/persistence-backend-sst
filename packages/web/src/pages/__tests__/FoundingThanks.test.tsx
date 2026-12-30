import { act, screen, waitFor } from "@testing-library/react";
import { renderPage, tokenFor } from "@/test-utils";
import FoundingThanks from "../FoundingThanks";
import * as metaPixel from "@/lib/metaPixel";
import * as auth from "@/founding/auth";

const COMPLETED = {
  status: "completed",
  accessReady: true,
  holdExpiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
  tier: "premium",
  months: 6,
  emailMasked: "bu•••@example.test",
  eventId: "evt-checkout-1",
  amountMinor: 3000,
  currency: "GBP",
};

function stubStatus(data: Record<string, unknown>, status = 200) {
  const mock = vi.fn(
    async () => new Response(JSON.stringify({ data }), { status }),
  );
  vi.stubGlobal("fetch", mock);
  return mock;
}

function render(sessionId = "cs_test_1") {
  return renderPage(<FoundingThanks />, {
    route: `/founding/thanks?session_id=${sessionId}`,
  });
}

describe("FoundingThanks", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("confirms the payment and points at the invite email", async () => {
    stubStatus(COMPLETED);
    render();
    expect(await screen.findByText(/payment received/i)).toBeDefined();
    expect(screen.getByText(/same account and sign-in method/i)).toBeDefined();
  });

  it("does not claim active access merely because payment completed", async () => {
    stubStatus({ ...COMPLETED, accessReady: false });
    render();
    expect(await screen.findByText(/payment received/i)).toBeDefined();
    expect(screen.getByText(/Access may take a moment/)).toBeDefined();
    expect(screen.queryByText(/Your founding access is active/)).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Activate an earlier purchase" })
        .getAttribute("href"),
    ).toBe("/founding/access");
  });

  it("shows only the masked address it was given", async () => {
    // The session id is in the URL, so the page must not reveal who paid to
    // anyone holding that link.
    stubStatus(COMPLETED);
    const { container } = render();
    expect(await screen.findByText("bu•••@example.test")).toBeDefined();
    expect(container.textContent).not.toContain("buyer@example.test");
  });

  it("fires Purchase with the SERVER's event id, once", async () => {
    // Minting a new id here would send Meta two unlinked purchases for one
    // sale and double the conversion the ads optimise on.
    const spy = vi.spyOn(metaPixel, "trackPurchase");
    stubStatus(COMPLETED);
    render();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith(
      "evt-checkout-1",
      30,
      "GBP",
      // Derived from the status endpoint's own tier/months, so the browser and
      // server copies of this purchase agree on the plan.
      "premium_6m",
    );
  });

  it("still reports a purchase whose plan it cannot name", async () => {
    // A term the website no longer sells must not silence the conversion —
    // better an unsegmentable Purchase than none at all.
    const spy = vi.spyOn(metaPixel, "trackPurchase");
    stubStatus({ ...COMPLETED, tier: "start_up_coach_plus" });
    render();
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    expect(spy).toHaveBeenCalledWith("evt-checkout-1", 30, "GBP", undefined);
  });

  it("fires no Purchase while the webhook has not landed", async () => {
    const spy = vi.spyOn(metaPixel, "trackPurchase");
    stubStatus({ ...COMPLETED, status: "open" });
    render();
    expect(await screen.findByText(/finishing up/i)).toBeDefined();
    expect(spy).not.toHaveBeenCalled();
  });

  it("fires no Purchase when the server has no event id to dedupe on", async () => {
    const spy = vi.spyOn(metaPixel, "trackPurchase");
    stubStatus({ ...COMPLETED, eventId: null });
    render();
    await screen.findByText(/payment received/i);
    expect(spy).not.toHaveBeenCalled();
  });

  it("keeps polling only while the answer can still change", async () => {
    stubStatus({ ...COMPLETED, status: "open" });
    render();
    await screen.findByText(/finishing up/i);
    const callsWhilePending = vi.mocked(fetch).mock.calls.length;
    expect(callsWhilePending).toBeGreaterThan(0);
  });

  it.each(["expired", "refunded"])(
    "says a %s checkout did not complete",
    async (status) => {
      stubStatus({ ...COMPLETED, status });
      render();
      expect(await screen.findByText(/no payment was taken/i)).toBeDefined();
    },
  );

  it("does not tell a paying buyer nothing was charged when OUR api is down", async () => {
    // This page is only reachable from Stripe's success url — i.e. only after
    // a payment. A failed read of our own status endpoint is our problem, not
    // evidence that no money moved.
    stubStatus({}, 404);
    render();
    expect(
      await screen.findByText(/can't confirm your payment just yet/i),
    ).toBeDefined();
    expect(screen.queryByText(/no payment was taken/i)).toBeNull();
  });

  it("does not spin forever when there is no session id at all", () => {
    const mock = stubStatus(COMPLETED);
    renderPage(<FoundingThanks />, { route: "/founding/thanks" });
    expect(screen.getByText(/no payment was taken/i)).toBeDefined();
    expect(mock).not.toHaveBeenCalled();
  });

  it("takes the session id out of the address bar before the pixel fires", async () => {
    // This page loads the Meta pixel, which transmits the full document
    // location. Leaving the id there hands a third party a key to the buyer's
    // tier, amount and masked address.
    stubStatus(COMPLETED);
    render();
    await screen.findByText(/payment received/i);
    await waitFor(() =>
      expect(window.location.search).not.toContain("session_id"),
    );
  });

  it("stops polling once the seat hold has lapsed", async () => {
    // `open` is not terminal on its own — the row only leaves it on a webhook
    // — so a bookmarked thanks page for an abandoned checkout would otherwise
    // poll 30 times a minute forever.
    stubStatus({
      ...COMPLETED,
      status: "open",
      holdExpiresAt: new Date(Date.now() - 1000).toISOString(),
    });
    render();
    await screen.findByText(/finishing up/i);
    const calls = vi.mocked(fetch).mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(vi.mocked(fetch).mock.calls.length).toBe(calls);
  });

  it("always offers a way to current plans", async () => {
    stubStatus(COMPLETED);
    render();
    expect(
      await screen.findByRole("link", { name: /view current plans/i }),
    ).toBeDefined();
  });

  describe("marketing email (PER-266)", () => {
    const KEY = "persistence.email-choice.founding_checkout";
    let fetcher: ReturnType<typeof vi.fn>;
    const sends = () =>
      fetcher.mock.calls.filter(([url]) =>
        String(url).endsWith("/me/email-updates"),
      );

    function stub(data: Record<string, unknown>, ticked = false) {
      sessionStorage.setItem(
        KEY,
        JSON.stringify({ ticked, step: "pay", account: "user-a" }),
      );
      sessionStorage.setItem("persistence.founding.campaign", "rugby");
      fetcher = vi.fn(
        async () => new Response(JSON.stringify({ data }), { status: 200 }),
      );
      vi.stubGlobal("fetch", fetcher);
    }

    beforeEach(() => {
      sessionStorage.clear();
      vi.stubEnv("VITE_CORE_API_URL", "https://api.example.test");
      vi.spyOn(auth, "activeSession").mockResolvedValue({
        accessToken: tokenFor("user-a"),
        refreshToken: "r",
        expiresAt: 9999999999,
      });
    });
    afterEach(() => vi.unstubAllEnvs());

    it("sends the answer once, when access is live", async () => {
      stub(COMPLETED, true);
      const first = render();
      await waitFor(() => expect(sends()).toHaveLength(1));
      expect(
        JSON.parse((sends()[0]![1] as RequestInit).body as string),
      ).toEqual({
        wants: false,
        surface: "founding_checkout",
        wording: "soft-opt-in-1",
        campaign: "rugby",
      });
      await waitFor(() => expect(sessionStorage.getItem(KEY)).toBeNull());
      first.unmount();
      render();
      await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(3));
      expect(sends()).toHaveLength(1);
    });

    it("sends as soon as it is paid, before access is live", async () => {
      stub({ ...COMPLETED, accessReady: false });
      render();
      await waitFor(() => expect(sends()).toHaveLength(1));
    });

    it.each([
      ["open", { ...COMPLETED, status: "open", accessReady: false }],
      ["expired", { ...COMPLETED, status: "expired", accessReady: false }],
    ])("sends nothing while the checkout is %s", async (_, data) => {
      stub(data);
      render();
      await waitFor(() => expect(fetcher).toHaveBeenCalled());
      await act(async () => {});
      expect(sends()).toHaveLength(0);
      expect(sessionStorage.getItem(KEY)).not.toBeNull();
    });

    it("still shows the page when the campaign can't be read", async () => {
      stub(COMPLETED);
      const read = Storage.prototype.getItem;
      vi.spyOn(Storage.prototype, "getItem").mockImplementation(function (
        this: Storage,
        name,
      ) {
        if (name === "persistence.founding.campaign") throw new Error("denied");
        return read.call(this, name);
      });
      render();
      await waitFor(() => expect(sends()).toHaveLength(1));
      expect(await screen.findByText(/payment received/i)).toBeDefined();
    });
  });
});
