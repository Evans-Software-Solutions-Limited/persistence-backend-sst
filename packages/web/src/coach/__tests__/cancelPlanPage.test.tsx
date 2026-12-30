import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import {
  afterCallback,
  afterSignIn,
  rememberSignInReturn,
} from "@/lib/coachPlans";
import { CoachApiError } from "../api/coachApi";
import { endSession } from "../api/coachAuth";
import { YouApiContext, youKeys, type YouApi } from "../you/api";
import { CancelPlanPage } from "../you/CancelPlanPage";
import { currentPath, fakeApi, renderCoach } from "./helpers";

const PLAN = {
  id: "row-1",
  periodEndsAt: "2027-03-03T12:00:00.000Z",
  cancelled: false,
  pastDue: true,
};

function open(
  management: ReturnType<typeof vi.fn>,
  cancelPlan: ReturnType<typeof vi.fn> = vi.fn(),
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  }),
) {
  renderCoach(
    <YouApiContext.Provider
      value={{ management, cancelPlan } as unknown as YouApi}
    >
      <CancelPlanPage />
    </YouApiContext.Provider>,
    {
      route: "/coach/cancel",
      path: "/coach/cancel",
      api: fakeApi(),
      queryClient,
    },
  );
  return { cancelPlan };
}

describe("/coach/cancel", () => {
  it("cancels for a coach whose card failed, without promising access", async () => {
    const { cancelPlan } = open(
      vi.fn().mockResolvedValue({ link: null, webPlan: PLAN }),
      vi.fn().mockResolvedValue({ subscription_ends_at: PLAN.periodEndsAt }),
    );
    expect(await screen.findByText("Payment failed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel plan" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog.textContent).not.toContain("You keep your coach workspace");
    expect(dialog.textContent).toContain("may still try your card");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Cancel plan" }),
    );
    expect(await screen.findByText("Cancelled")).toBeTruthy();
    expect(cancelPlan).toHaveBeenCalledWith("row-1", expect.any(String));
    expect(screen.queryByRole("button", { name: "Cancel plan" })).toBeNull();
  });

  it("asks a signed-out coach to sign in, then brings them back", async () => {
    // What coachFetch does with no session, or one the server refuses.
    const signedOut = () => {
      endSession();
      return Promise.reject(new CoachApiError(401, null));
    };
    open(vi.fn(signedOut));
    await vi.waitFor(() =>
      expect(currentPath()).toBe("/coach/login?next=cancel"),
    );
    expect(afterSignIn("?next=cancel")).toBe("/coach/cancel");
  });

  it("forgets the plan when the session ends while cancelling", async () => {
    const queryClient = new QueryClient();
    open(
      vi.fn().mockResolvedValue({ link: null, webPlan: PLAN }),
      vi.fn(() => {
        endSession();
        return Promise.reject(new CoachApiError(401, null));
      }),
      queryClient,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Cancel plan",
      }),
    );
    await vi.waitFor(() =>
      expect(currentPath()).toBe("/coach/login?next=cancel"),
    );
    expect(queryClient.getQueryData(youKeys.management)).toBeUndefined();
  });

  it("only goes to the pages it knows after sign-in", () => {
    for (const next of ["https://evil.test", "toString", "", "//evil.test"]) {
      const search = `?next=${encodeURIComponent(next)}`;
      expect(afterSignIn(search)).toBe("/coach/today");
      rememberSignInReturn(search);
      expect(afterCallback("")).toBe("/coach/today");
    }
  });

  it("sends a store plan to its store, and says when there is no plan", async () => {
    open(
      vi.fn().mockResolvedValue({
        link: { managementUrl: "https://apps.test/subs", store: "app_store" },
        webPlan: null,
      }),
    );
    expect(await screen.findByText(/no plan paid by card/)).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Managed in the App Store" })
        .getAttribute("href"),
    ).toBe("https://apps.test/subs");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("can try again when the plan didn't load", async () => {
    open(
      vi
        .fn()
        .mockRejectedValueOnce(new CoachApiError(500, null))
        .mockResolvedValue({
          link: null,
          webPlan: { ...PLAN, pastDue: false },
        }),
    );
    fireEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Renews 3 Mar 2027")).toBeTruthy();
  });
});
