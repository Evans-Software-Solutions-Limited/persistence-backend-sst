import { afterEach, describe, expect, it, vi } from "vitest";
import { showsErrorDetails, withErrorDetail } from "../stage";

afterEach(() => vi.unstubAllEnvs());

describe("showsErrorDetails", () => {
  it.each([
    ["production", false],
    [" production ", false],
    [undefined, false],
    ["", false],
    ["staging", true],
    ["brad", true],
  ])("%j: %s", (stage, shows) => {
    vi.stubEnv("SST_STAGE", stage);
    expect(showsErrorDetails()).toBe(shows);
    expect(withErrorDetail("Failed", "select 1")).toBe(
      shows ? "Failed: select 1" : "Failed",
    );
  });
});
