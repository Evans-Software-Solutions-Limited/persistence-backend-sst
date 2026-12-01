import { describe, expect, it, vi } from "vitest";

const coachFetch = vi.hoisted(() =>
  vi.fn(async (path: string) => ({ data: { path } })),
);
vi.mock("../api/coachApi", () => ({ coachFetch }));

import { aiSummaryApi, aiSummaryKey } from "../clients/aiSummary/api";

/** PER-128: the summary read calls its coach route and unwraps `data`. */
describe("aiSummaryApi", () => {
  it("reads the client's AI summary route (a GET, no generate call)", async () => {
    expect(await aiSummaryApi.summary("c 1")).toEqual({
      path: "/trainers/me/clients/c%201/ai-summary",
    });
    expect(coachFetch).toHaveBeenCalledWith(
      "/trainers/me/clients/c%201/ai-summary",
    );
  });

  it("one key per client, under coach", () => {
    expect(aiSummaryKey("a")).toEqual(["coach", "ai-summary", "a"]);
  });
});
