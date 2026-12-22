import React from "react";
import { fireEvent } from "@testing-library/react-native";
import {
  rawTextOutsideText,
  renderWithTheme,
} from "../../../../__tests__/test-utils";
import { TogetherHubPresenter } from "../TogetherHubPresenter";
const partners = [
  {
    userId: "tom",
    name: "Tom Vance",
    live: { sessionId: "s1", occupancy: 2, workoutName: "Push A" },
  },
  { userId: "brad", name: "Brad Evans", since: "July" },
  { userId: "ines", name: "Inés Marco" },
  {
    userId: "lena",
    name: "Lena Ford",
    live: { sessionId: "s2", occupancy: 4 },
  },
];
const props = () => ({
  accessState: "allowed" as const,
  onUpgrade: jest.fn(),
  onRetry: jest.fn(),
  onStart: jest.fn(),
  onJoin: jest.fn(),
  onResume: jest.fn(),
  partners,
  onPartner: jest.fn(),
  onJoinOnline: jest.fn(),
  onAddPartner: jest.fn(),
  onSettings: jest.fn(),
  refreshing: false,
  onRefresh: jest.fn(),
});
it("shows start and join, partners with Online sessions, add and settings (canvas G1)", () => {
  const p = props(),
    r = renderWithTheme(<TogetherHubPresenter {...p} />);
  fireEvent.press(r.getByLabelText("Start a session"));
  fireEvent.press(r.getByLabelText("Join a session"));
  expect(p.onStart).toHaveBeenCalledTimes(1);
  expect(p.onJoin).toHaveBeenCalledTimes(1);
  expect(r.getByText(/^Training partners\s+4$/)).toBeTruthy();
  expect(r.getByText("Training now · Push A · 2 of 4 · Online")).toBeTruthy();
  expect(r.getByText("Partners since July")).toBeTruthy();
  expect(r.getByText("Training partner")).toBeTruthy();
  fireEvent.press(r.getByLabelText("Join Tom Vance"));
  expect(p.onJoinOnline).toHaveBeenCalledWith("s1");
  expect(
    r.getByLabelText("Join Lena Ford").props.accessibilityState.disabled,
  ).toBe(true);
  expect(r.getByText("Full")).toBeTruthy();
  fireEvent.press(r.getByLabelText("View Brad Evans"));
  expect(p.onPartner).toHaveBeenCalledWith("brad");
  // Without `nearby` (the fallback): no Nearby copy anywhere on the hub.
  expect(
    r.getByText("Pick a workout, then how you train together"),
  ).toBeTruthy();
  expect(r.getByText("Enter a code or scan a QR")).toBeTruthy();
  fireEvent.press(r.getByText("Add a partner"));
  expect(p.onAddPartner).toHaveBeenCalledTimes(1);
  fireEvent.press(r.getByText("Together settings"));
  expect(p.onSettings).toHaveBeenCalledTimes(1);
  expect(rawTextOutsideText(r)).toEqual([]);
  expect(r.queryByText(/[Nn]earby/)).toBeNull();
  expect(
    r.getByTestId("together-hub-content").props.refreshControl.props.onRefresh,
  ).toBe(p.onRefresh);
});
it("offers Nearby in the copy when it is on (TOGETHER_NEARBY_ENABLED)", () => {
  const r = renderWithTheme(<TogetherHubPresenter {...props()} nearby />);
  expect(
    r.getByText("Pick a workout, then how you train together"),
  ).toBeTruthy();
  expect(
    r.getByText("Scan a QR, enter a code, or find one nearby"),
  ).toBeTruthy();
});
it("explains an empty partner list and a partner-load error", () => {
  const r = renderWithTheme(
    <TogetherHubPresenter
      {...props()}
      partners={[]}
      partnersError="Could not refresh training partners."
    />,
  );
  expect(r.getByText(/^Training partners\s+0$/)).toBeTruthy();
  expect(r.getByText("Add a partner")).toBeTruthy();
  expect(r.getByText("Could not refresh training partners.")).toBeTruthy();
});
it("preserves an active workout rather than offering another start or join", () => {
  const p = props(),
    r = renderWithTheme(<TogetherHubPresenter {...p} activeWorkout />);
  expect(r.queryByLabelText("Join a session")).toBeNull();
  expect(r.queryByLabelText("Start a session")).toBeNull();
  expect(r.queryByLabelText("Join Tom Vance")).toBeNull();
  fireEvent.press(r.getByText("Back to my workout"));
  expect(p.onResume).toHaveBeenCalled();
  r.rerender(
    <TogetherHubPresenter {...p} activeWorkout onResume={undefined} />,
  );
  fireEvent.press(r.getByText("Back to my workout"));
});
it.each(["locked", "pending", "unavailable"] as const)(
  "gates the hub for %s access",
  (accessState) => {
    const p = props(),
      r = renderWithTheme(
        <TogetherHubPresenter {...p} accessState={accessState} />,
      );
    expect(r.queryByLabelText("Join a session")).toBeNull();
    expect(r.queryByLabelText("Start a session")).toBeNull();
    if (accessState === "locked") {
      fireEvent.press(r.getByText("View subscriptions"));
      fireEvent.press(r.getByText("Check access again"));
      expect(p.onUpgrade).toHaveBeenCalled();
      expect(p.onRetry).toHaveBeenCalled();
    }
    if (accessState === "pending")
      expect(r.getByLabelText("Checking your Together access")).toBeTruthy();
    if (accessState === "unavailable") {
      fireEvent.press(r.getByText("Retry access check"));
      expect(p.onRetry).toHaveBeenCalled();
    }
  },
);
it("surfaces an error line above the rows", () => {
  const r = renderWithTheme(
    <TogetherHubPresenter {...props()} error="Something went wrong" />,
  );
  expect(r.getByText("Something went wrong")).toBeTruthy();
  expect(r.getByLabelText("Start a session")).toBeTruthy();
});
