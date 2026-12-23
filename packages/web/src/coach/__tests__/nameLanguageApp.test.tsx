import { screen } from "@testing-library/react";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import App from "@/App";
import { renderPage } from "@/test-utils";
import { refreshNamesOnLanguageChange } from "../lib/nameLanguage";

vi.mock("../lib/nameLanguage", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/nameLanguage")>();
  return {
    ...real,
    refreshNamesOnLanguageChange: vi.fn(real.refreshNamesOnLanguageChange),
  };
});

afterEach(() => localStorage.clear());

/** PER-246: the website itself starts the refresh, once, with its own cache. */
it("starts refreshing names when the coach workspace loads", async () => {
  window.history.replaceState(null, "", "/coach/login");
  renderPage(<App />, { route: "/coach/login" });
  // The workspace is its own chunk: its first load can be slow.
  await screen.findAllByText("Sign in", {}, { timeout: 15_000 });
  expect(refreshNamesOnLanguageChange).toHaveBeenCalledTimes(1);
  expect(
    vi.mocked(refreshNamesOnLanguageChange).mock.calls[0]![0],
  ).toBeInstanceOf(QueryClient);
}, 20_000);
