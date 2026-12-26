import { afterEach, expect, it, vi } from "vitest";
import { languagesOffered } from "../language";

// A production build with the real `release.json`: nothing here mocks it.
afterEach(() => vi.unstubAllEnvs());

it("offers German in a production build", () => {
  vi.stubEnv("VITE_SHOW_UNRELEASED_LANGUAGES", "");
  expect(languagesOffered()).toEqual(["en", "de"]);
});
