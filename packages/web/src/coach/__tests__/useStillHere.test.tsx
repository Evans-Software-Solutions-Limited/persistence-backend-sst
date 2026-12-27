import { act, cleanup, render, screen } from "@testing-library/react";
import { BrowserRouter, Link, Route, Routes, useNavigate } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStillHere } from "../clients/workout/useLeaveGuard";

/** PER-262: a request that comes back as the coach leaves its page. */

let reply!: () => void;

function Page() {
  const stillHere = useStillHere();
  const navigate = useNavigate();
  const send = async () => {
    await new Promise<void>((resolve) => (reply = resolve));
    if (stillHere()) void navigate("/done");
  };
  return <button onClick={() => void send()}>Send</button>;
}

beforeEach(() => {
  window.history.replaceState(null, "", "/page");
  // The browser's own router: the address changes before the page does.
  render(
    <BrowserRouter>
      <Link to="/menu">Menu</Link>
      <Routes>
        <Route path="/page" element={<Page />} />
        <Route path="/menu" element={<p>The menu page</p>} />
        <Route path="/done" element={<p>The done page</p>} />
      </Routes>
    </BrowserRouter>,
  );
  act(() => screen.getByRole("button", { name: "Send" }).click());
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("still on the page, the reply moves them on", async () => {
  await act(async () => reply());
  expect(screen.getByText("The done page")).toBeTruthy();
});

it("on their way out, the reply doesn't pull them back", async () => {
  // Without act(), React draws the next page when a browser would: later.
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
  screen.getByRole("link", { name: "Menu" }).click();
  expect(window.location.pathname).toBe("/menu");
  expect(screen.getByRole("button", { name: "Send" })).toBeTruthy();
  reply();
  expect(await screen.findByText("The menu page")).toBeTruthy();
  expect(window.location.pathname).toBe("/menu");
});
