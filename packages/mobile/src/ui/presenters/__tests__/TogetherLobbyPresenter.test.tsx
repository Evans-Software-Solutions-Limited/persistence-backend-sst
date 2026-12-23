import React from "react";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  TogetherLobbyPresenter,
  togetherErrorCopy,
  type TogetherLobbyPresenterProps,
} from "../TogetherLobbyPresenter";
import type { TogetherLobbySnapshot } from "@/domain/ports/togetherLobby.port";
const props = (
  phase: TogetherLobbySnapshot["phase"] = "idle",
): TogetherLobbyPresenterProps => ({
  snapshot: { phase, members: [], pending: [] },
  screen: "start",
  code: "",
  notice: "",
  workoutName: "Lower Body B",
  audience: "invite-only",
  onAudienceChange: jest.fn(),
  onBrowse: jest.fn(),
  onSelectDiscovered: jest.fn(),
  onUseInvitation: jest.fn(),
  onCodeChange: jest.fn(),
  onHost: jest.fn(),
  onSelect: jest.fn(),
  onJoin: jest.fn(),
  onScan: jest.fn(),
  onCopy: jest.fn(),
  onReconnect: jest.fn(),
  onCancel: jest.fn(),
  onApprove: jest.fn(),
  onDecline: jest.fn(),
});
it("offers paid-only host preparation without changing personal logging", () => {
  const p = props();
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(
    r.getByText(/Everyone needs a qualifying paid subscription/),
  ).toBeTruthy();
  fireEvent.press(r.getByText("Start the session"));
  expect(p.onHost).toHaveBeenCalledTimes(1);
  fireEvent.press(r.getByText("Cancel · keep training on my own"));
  expect(p.onCancel).toHaveBeenCalledTimes(1);
});
it("entry verifies an invitation before explicit joining", () => {
  const p = { ...props(), screen: "join" as const };
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  fireEvent.press(r.getByText("Continue"));
  expect(p.onSelect).not.toHaveBeenCalled();
  fireEvent.changeText(r.getByLabelText("Session invitation"), "signed-invite");
  expect(p.onCodeChange).toHaveBeenCalledWith("signed-invite");
  r.rerender(<TogetherLobbyPresenter {...p} code="signed-invite" />);
  fireEvent.press(r.getByText("Continue"));
  expect(p.onSelect).toHaveBeenCalledTimes(1);
  expect(p.onJoin).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Scan a QR code"));
  expect(p.onScan).toHaveBeenCalledTimes(1);
});
it("shows signed selection and separate consent, with no implied PREV/log-for grants", () => {
  const p = props("selected");
  p.snapshot.selection = { hostUserId: "host-id", workoutName: "Lower Body B" };
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(r.getByText("Lower Body B")).toBeTruthy();
  expect(r.getByText(/does not share your history/)).toBeTruthy();
  fireEvent.press(r.getByText("Join the lobby"));
  expect(p.onJoin).toHaveBeenCalledTimes(1);
});
it("host approval and rejection target authenticated request IDs", () => {
  const p = props("hosting");
  p.snapshot = {
    ...p.snapshot,
    role: "host",
    invitation: "invite",
    members: [
      { userId: "h", host: true },
      { userId: "g", host: false },
    ],
    pending: [{ peerId: "peer", userId: "guest" }],
  };
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(r.getByText("Athletes · 2 of 4")).toBeTruthy();
  fireEvent.press(r.getByText("Approve"));
  expect(p.onApprove).toHaveBeenCalledWith("peer");
  fireEvent.press(r.getByText("Decline"));
  expect(p.onDecline).toHaveBeenCalledWith("peer");
  fireEvent.press(r.getByText("Copy invitation"));
  expect(p.onCopy).toHaveBeenCalledTimes(1);
  expect(r.getByText("Leave lobby · keep my workout")).toBeTruthy();
});
it.each([
  "disabled",
  "preparing",
  "searching",
  "browsing",
  "connecting",
  "pending-approval",
  "joined",
  "reconnecting",
  "unavailable",
  "full",
] as const)("honest %s state", (phase) => {
  const p = props(phase);
  p.notice = "Personal workout retained";
  p.snapshot.error = "wifi_unavailable";
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(r.queryByText("Start the session")).toBeNull();
  expect(r.getByText("Personal workout retained")).toBeTruthy();
  if (phase === "reconnecting") {
    fireEvent.press(r.getByText("Reconnect"));
    expect(p.onReconnect).toHaveBeenCalledTimes(1);
  }
});
it.each([
  undefined,
  "expired",
  "offline-unprepared",
  "unauthorized",
  "permission",
  "unreachable",
  "invalid-proof",
  "declined",
  "key-unavailable",
  "other",
])("explains %s without treating internet as LAN permission", (code) => {
  expect(togetherErrorCopy(code)).toEqual(code ? expect.any(String) : "");
});
it("offers private by default and makes network exposure a deliberate choice", () => {
  const p = props();
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(
    r.getByRole("radio", { name: "Private" }).props.accessibilityState.checked,
  ).toBe(true);
  fireEvent.press(r.getByRole("radio", { name: "Open nearby" }));
  expect(p.onAudienceChange).toHaveBeenCalledWith("open");
  expect(p.onHost).not.toHaveBeenCalled();
  r.rerender(<TogetherLobbyPresenter {...p} audience="open" />);
  expect(
    r.getByRole("radio", { name: "Open nearby" }).props.accessibilityState
      .checked,
  ).toBe(true);
  fireEvent.press(r.getByRole("radio", { name: "Private" }));
  expect(p.onAudienceChange).toHaveBeenLastCalledWith("invite-only");
});
it("starts bounded browsing explicitly and selects without joining, even if advertised full", () => {
  const p = { ...props(), screen: "join" as const };
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  fireEvent.press(r.getByText("Find an open lobby nearby"));
  expect(p.onBrowse).toHaveBeenCalledTimes(1);
  expect(p.onJoin).not.toHaveBeenCalled();
  r.rerender(
    <TogetherLobbyPresenter
      {...p}
      snapshot={{ phase: "browsing", members: [], pending: [], discovered: [] }}
    />,
  );
  expect(r.getByText(/No verified open lobbies found yet/)).toBeTruthy();
  r.rerender(
    <TogetherLobbyPresenter
      {...p}
      snapshot={{
        phase: "browsing",
        members: [],
        pending: [],
        discovered: [
          {
            sessionId: "s",
            hostUserId: "h",
            workoutName: "Pull day",
            memberCount: 4,
          },
        ],
      }}
    />,
  );
  expect(r.queryByText(/No verified open lobbies found yet/)).toBeNull();
  expect(r.getByText("Athletes · 4 of 4 at last check")).toBeTruthy();
  fireEvent.press(r.getByText("View lobby"));
  expect(p.onSelectDiscovered).toHaveBeenCalledWith("s");
  expect(p.onJoin).not.toHaveBeenCalled();
  fireEvent.press(r.getByText("Search again"));
  expect(p.onBrowse).toHaveBeenCalledTimes(2);
  fireEvent.press(r.getByText("Use a code or QR instead"));
  expect(p.onUseInvitation).toHaveBeenCalledTimes(1);
});
it.each(["open", "invite-only"] as const)(
  "shows actual host audience %s",
  (audience) => {
    const p = props("hosting");
    p.snapshot = { ...p.snapshot, role: "host", audience };
    const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
    expect(
      r.getByText(
        audience === "open"
          ? "Open · discoverable nearby"
          : "Private · code or QR only",
      ),
    ).toBeTruthy();
  },
);

it("distinguishes stale discovery from credential expiry without requiring internet", () => {
  expect(togetherErrorCopy("discovery-expired")).toContain(
    "Search nearby again",
  );
  expect(togetherErrorCopy("discovery-expired")).not.toContain("renew");
  expect(togetherErrorCopy("host-unavailable")).toContain(
    "choose another lobby",
  );
  expect(togetherErrorCopy("host-unavailable")).not.toContain(
    "paid subscription",
  );
  expect(togetherErrorCopy("expired")).toContain("renew");
});

it("blocked host invitation directs the athlete to another lobby, not a replacement code", () => {
  const p = props("unavailable");
  p.snapshot.error = "host-unavailable";
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(r.getByText(/This host is no longer available to join/)).toBeTruthy();
  expect(r.queryByText(/Ask the host for a new code or QR/)).toBeNull();
  expect(r.queryByText("Join the lobby")).toBeNull();
});

it.each(["active", "reconnecting", "local-only", "paused"] as const)(
  "reports %s own-workout durability without claiming server acceptance",
  (sharing) => {
    const p = props(sharing === "local-only" ? "idle" : "joined");
    const r = renderWithTheme(
      <TogetherLobbyPresenter
        {...p}
        workoutStatus={{
          sessionId: "s",
          executionId: "e",
          localSessionId: "l",
          sharing,
          receivedCount: 3,
          pendingCount: 2,
        }}
      />,
    );
    expect(r.getByText("My workout")).toBeTruthy();
    expect(
      r.getByText(/Your complete workout journal is retained/),
    ).toBeTruthy();
    expect(
      r.getByText(
        /private shared view|shared views have separate delivery receipts/i,
      ),
    ).toBeTruthy();
    expect(r.queryByText("Start the session")).toBeNull();
    expect(r.queryByText(/Your workout remains personal/)).toBeNull();
    if (sharing === "paused")
      expect(r.getByText(/sharing stays paused/)).toBeTruthy();
    if (sharing === "local-only")
      expect(r.getByText(/does not rejoin or reopen/)).toBeTruthy();
  },
);
it("requires promotion consent separately from admission", () => {
  const p = props("joined"),
    onPromote = jest.fn();
  const r = renderWithTheme(
    <TogetherLobbyPresenter {...p} onPromote={onPromote} />,
  );
  expect(onPromote).not.toHaveBeenCalled();
  expect(
    r.getByText(/Your exercises and logged sets stay in place/),
  ).toBeTruthy();
  expect(r.getByText(/own result before saving/)).toBeTruthy();
  fireEvent.press(r.getByText("Use my workout in Together"));
  expect(onPromote).toHaveBeenCalledTimes(1);
});

it.each([
  ["hosting", "nearby"],
  ["browsing", "nearby"],
  ["searching", "nearby"],
  ["hosting", "lan"],
  ["browsing", "lan"],
  ["searching", "lan"],
] as const)(
  "describes %s as nearby on the %s transport with no Wi-Fi or hotspot wording",
  (phase, transport) => {
    const p = props(phase);
    p.snapshot.transport = transport;
    const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
    expect(r.queryByText(/Wi-Fi|hotspot/)).toBeNull();
    expect(r.getAllByText(/nearby/i).length).toBeGreaterThan(0);
  },
);
it("keeps LAN-fallback error hints honest about the same Wi-Fi while nearby hints name Bluetooth", () => {
  expect(togetherErrorCopy("permission-denied", "nearby")).toMatch(
    /Bluetooth and nearby-device/,
  );
  expect(togetherErrorCopy("timeout", "nearby")).toMatch(/both phones nearby/);
  expect(togetherErrorCopy("permission-denied", "lan", "android")).toMatch(
    /Nearby connection is not available on this phone, so both phones need the same Wi-Fi/,
  );
  expect(togetherErrorCopy("timeout", "lan", "android")).toMatch(
    /share the same Wi-Fi/,
  );
  // iOS LAN is peer-to-peer Wi-Fi: Wi-Fi on, no network, no "same Wi-Fi".
  for (const code of ["permission-denied", "timeout", "connect_failed"]) {
    const copy = togetherErrorCopy(code, "lan", "ios");
    expect(copy).toMatch(/Wi-Fi switched on/);
    expect(copy).not.toMatch(/same Wi-Fi/);
  }
  expect(togetherErrorCopy("connect_failed", "lan", "android")).toMatch(
    /same Wi-Fi/,
  );
  expect(togetherErrorCopy("permission-denied")).toMatch(
    /Bluetooth and nearby-device/,
  );
  for (const transport of ["lan", "nearby"] as const) {
    const p = props("idle");
    p.snapshot.transport = transport;
    const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
    expect(r.getByText("Anyone near you can ask to join")).toBeTruthy();
    expect(r.getByText("Open nearby")).toBeTruthy();
    expect(r.queryByText(/Android|hotspot|Wi-Fi/)).toBeNull();
    r.unmount();
  }
});

it("discovery expiry asks to search nearby on every transport and join copy never names a network", () => {
  expect(togetherErrorCopy("discovery-expired", "nearby")).toMatch(
    /Search nearby again/,
  );
  expect(togetherErrorCopy("discovery-expired", "lan")).toMatch(
    /Search nearby again/,
  );
  expect(togetherErrorCopy("removed-from-session")).toMatch(
    /own workout remains/,
  );
  const p = props("browsing");
  const r = renderWithTheme(
    <TogetherLobbyPresenter
      {...p}
      snapshot={{ ...p.snapshot, transport: "lan" }}
    />,
  );
  expect(
    r.getByText(/Only reachable nearby open lobbies appear here/),
  ).toBeTruthy();
  for (const transport of ["nearby", "lan"] as const) {
    r.rerender(
      <TogetherLobbyPresenter
        {...p}
        screen="join"
        snapshot={{ ...p.snapshot, phase: "idle", transport }}
      />,
    );
    expect(r.getByText("Find an open lobby nearby")).toBeTruthy();
    expect(r.getByText(/Keep both phones nearby/)).toBeTruthy();
    expect(r.queryByText(/Wi-Fi|hotspot|Android/)).toBeNull();
  }
});

it.each([
  ["authentication-required", "Sign in again"],
  ["signed-out", "Sign in again"],
  ["service-unavailable", "account or app environment"],
  ["device-revoked", "was revoked"],
  ["registration-conflict", "register this device"],
  ["registration-invalid", "date and time"],
  ["unauthorized", "could not be authorized"],
  ["ineligible", "could not be authorized"],
])(
  "shows the specific %s failure without mislabeling it a subscription denial",
  (code, message) => {
    const p = props("unavailable");
    p.snapshot.error = code;
    const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
    expect(r.getByText(togetherErrorCopy(code))).toBeTruthy();
    expect(togetherErrorCopy(code)).toContain(message);
    expect(
      r.queryByText(/Every athlete needs a qualifying paid subscription/),
    ).toBeNull();
  },
);
it.each(["paid-required", "PAID_REQUIRED"])(
  "identifies explicit %s subscription denial",
  (code) => {
    expect(togetherErrorCopy(code)).toContain("qualifying paid subscription");
  },
);

it("shows named athlete cards without exposing internal account IDs", () => {
  const p = props("hosting");
  p.accountId = "private-owner-id";
  p.athleteNames = {
    "private-owner-id": "Brad Evans",
    "private-guest-id": "Mia",
  };
  p.snapshot.members = [
    { userId: "private-owner-id", host: true },
    { userId: "private-guest-id", host: false },
    { userId: "unknown-private-id", host: false },
  ];
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(r.getByText("Brad Evans")).toBeTruthy();
  expect(r.getByText("Mia")).toBeTruthy();
  expect(r.getByText("Athlete 3")).toBeTruthy();
  expect(r.getByText("Host · You")).toBeTruthy();
  expect(
    r.queryByText(/private-id|private-owner-id|private-guest-id/),
  ).toBeNull();
});

it("names connect-stage and handshake failures instead of the generic last line", () => {
  expect(togetherErrorCopy("connect_failed", "nearby")).toMatch(
    /found nearby, but the connection could not be opened/,
  );
  expect(togetherErrorCopy("connection_rejected", "lan", "android")).toMatch(
    /same Wi-Fi/,
  );
  expect(togetherErrorCopy("connection_rejected", "lan", "ios")).toMatch(
    /Wi-Fi switched on/,
  );
  expect(togetherErrorCopy("unknown_endpoint")).toMatch(/could not be opened/);
  expect(togetherErrorCopy("connection_closed")).toMatch(/could not be opened/);
  expect(togetherErrorCopy("handshake_failed")).toMatch(
    /secure handshake failed/,
  );
  expect(togetherErrorCopy("channel_failed")).toMatch(
    /secure handshake failed/,
  );
  expect(togetherErrorCopy("protocol_failed")).toMatch(
    /secure handshake failed/,
  );
  expect(togetherErrorCopy("authentication_timeout")).toMatch(
    /secure handshake failed/,
  );
  expect(togetherErrorCopy("already_started")).toMatch(/still busy/);
  expect(togetherErrorCopy("not_started")).toMatch(/still busy/);
  expect(togetherErrorCopy("cancelled")).toMatch(/still busy/);
  expect(togetherErrorCopy("nearby_unavailable", "nearby")).toMatch(
    /Check Bluetooth and nearby-device permissions/,
  );
  // Existing codes keep their copy.
  expect(togetherErrorCopy("connect_timeout", "nearby")).toMatch(
    /could not be reached/,
  );
  expect(togetherErrorCopy("unreachable-host")).toMatch(/could not be reached/);
  expect(togetherErrorCopy("something-new")).toMatch(
    /Could not connect securely/,
  );
});
it("a guest who left the session is told so, not the generic secure-connection line (TestFlight 31 Oct)", () => {
  for (const code of ["session-left", "Local sharing closed"]) {
    expect(togetherErrorCopy(code)).toBe(
      "You left this session, so you can’t rejoin it. Keep training on your own, or ask the host to start a new session.",
    );
  }
});
it("shows the raw diagnostic code and shares the Together log only when diagnostics are offered", () => {
  const p = props("unavailable");
  p.snapshot.error = "connect_failed";
  p.snapshot.transport = "nearby";
  const hidden = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(hidden.queryByTestId("together-diagnostic-code")).toBeNull();
  expect(hidden.queryByText("Share Together log")).toBeNull();
  hidden.unmount();
  const onShareDiagnostics = jest.fn();
  const r = renderWithTheme(
    <TogetherLobbyPresenter {...p} onShareDiagnostics={onShareDiagnostics} />,
  );
  expect(
    r.getByText("Diagnostic: connect_failed · nearby transport"),
  ).toBeTruthy();
  fireEvent.press(r.getByText("Share Together log"));
  expect(onShareDiagnostics).toHaveBeenCalledTimes(1);
  r.unmount();
  const idle = renderWithTheme(
    <TogetherLobbyPresenter
      {...props("idle")}
      onShareDiagnostics={onShareDiagnostics}
    />,
  );
  expect(idle.queryByText("Share Together log")).toBeNull();
  expect(idle.queryByTestId("together-diagnostic-code")).toBeNull();
});

it("your own seat reads You beside your initials, photo or a person icon, never Y (PER-256)", () => {
  const p = props("joined");
  p.accountId = "me";
  p.snapshot = {
    ...p.snapshot,
    members: [
      { userId: "h", host: true },
      { userId: "me", host: false },
    ],
  };
  p.athleteNames = { h: "Kai Anand", me: "You" };
  const r = renderWithTheme(<TogetherLobbyPresenter {...p} />);
  expect(r.getByText("You")).toBeTruthy();
  expect(r.getByText("KA")).toBeTruthy();
  expect(r.getByTestId("together-avatar-icon")).toBeTruthy();
  expect(r.queryByText("Y")).toBeNull();
  const own = { name: "Mia Osei", avatarUrl: "https://x.test/m.jpg" };
  r.rerender(<TogetherLobbyPresenter {...p} own={own} />);
  fireEvent(r.getByTestId("image"), "error");
  expect(r.getByText("MO")).toBeTruthy();
});
