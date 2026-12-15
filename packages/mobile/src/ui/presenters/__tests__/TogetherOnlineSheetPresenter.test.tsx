import React from "react";
import { Text } from "react-native";
import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  START_FAILED_COPY,
  TogetherOnlineSheetPresenter,
  togetherOnlineSheetTitle,
} from "../TogetherOnlineSheetPresenter";

type Props = React.ComponentProps<typeof TogetherOnlineSheetPresenter>;
const you = { id: "me", name: "You" };
const partners = [
  { id: "a", name: "Kai" },
  { id: "b", name: "Sam" },
  { id: "c", name: "Ali" },
];
function props(over: Partial<Props> = {}): Props {
  return {
    mode: "host",
    workoutName: "Upper B — Volume",
    members: [you],
    code: "4KQ928",
    qr: <Text>QR</Text>,
    onShare: jest.fn(),
    onCopy: jest.fn(),
    onShowQr: jest.fn(),
    onEnd: jest.fn(),
    onRetry: jest.fn(),
    onCancel: jest.fn(),
    ...over,
  };
}
/** Copy Brad asked to be removed from every state (build 40, 15 Dec). */
const REMOVED = [
  /qualifying paid subscription/,
  /Internet is required/,
  /Remote · training partners/,
  /each athlete owns their result/,
  /awaiting server acknowledgement/,
  /Retry connection/,
  /Join deliberately/,
  /Review my result/,
  /^Training partners$/,
  /visibility to training partners/,
];
function expectNoClutter(r: ReturnType<typeof renderWithTheme>) {
  for (const copy of REMOVED) expect(r.queryByText(copy)).toBeNull();
}

describe("TogetherOnlineSheetPresenter", () => {
  it("hosting with nobody joined: QR, code, Share, Copy, just you, End", () => {
    const p = props();
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    expect(r.getByText("Invite partners")).toBeTruthy();
    expect(r.getByText("QR")).toBeTruthy();
    expect(r.getByTestId("together-session-code").props.children).toBe(
      "4KQ-928",
    );
    expect(r.getByText("Who’s in · 1 of 4")).toBeTruthy();
    expect(r.getByText("You")).toBeTruthy();
    expect(r.getByText("No one has joined yet.")).toBeTruthy();
    expectNoClutter(r);
    fireEvent.press(r.getByText("Share"));
    fireEvent.press(r.getByText("Copy code"));
    fireEvent.press(r.getByText("End shared session"));
    expect(p.onShare).toHaveBeenCalledTimes(1);
    expect(p.onCopy).toHaveBeenCalledTimes(1);
    expect(p.onEnd).toHaveBeenCalledTimes(1);
  });

  it("hosting with one partner lists them and drops the empty line", () => {
    const r = renderWithTheme(
      <TogetherOnlineSheetPresenter
        {...props({ members: [you, partners[0]!] })}
      />,
    );
    expect(r.getByText("Who’s in · 2 of 4")).toBeTruthy();
    expect(r.getByText("Kai")).toBeTruthy();
    expect(r.queryByText("No one has joined yet.")).toBeNull();
  });

  it("hosting with three partners shows a full list of four names", () => {
    const r = renderWithTheme(
      <TogetherOnlineSheetPresenter
        {...props({ members: [you, ...partners] })}
      />,
    );
    expect(r.getByText("Who’s in · 4 of 4")).toBeTruthy();
    for (const name of ["You", "Kai", "Sam", "Ali"])
      expect(r.getByText(name)).toBeTruthy();
  });

  it("without a QR offers Show QR code and holds Share", () => {
    const p = props({ qr: undefined });
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    fireEvent.press(r.getByText("Show QR code"));
    expect(p.onShowQr).toHaveBeenCalledTimes(1);
    fireEvent.press(r.getByText("Share"));
    expect(p.onShare).not.toHaveBeenCalled();
    r.rerender(<TogetherOnlineSheetPresenter {...p} busy />);
    expect(r.getByText("Preparing QR code…")).toBeTruthy();
  });

  it("without a session code Copy does nothing and no code is shown", () => {
    const p = props({ code: undefined });
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    expect(r.queryByTestId("together-session-code")).toBeNull();
    fireEvent.press(r.getByText("Copy code"));
    expect(p.onCopy).not.toHaveBeenCalled();
  });

  it("shows join requests from people who are not partners", () => {
    const r = renderWithTheme(
      <TogetherOnlineSheetPresenter
        {...props({ requests: <Text>Jo wants to join</Text> })}
      />,
    );
    expect(r.getByText("Jo wants to join")).toBeTruthy();
  });

  it("joined as a guest: the workout, who's in and Leave, no invite", () => {
    const p = props({
      mode: "guest",
      hostName: "Kai",
      members: [you, partners[0]!],
    });
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    expect(r.getByText("Upper B — Volume")).toBeTruthy();
    expect(r.getByText("Kai")).toBeTruthy();
    expect(r.queryByText("Invite partners")).toBeNull();
    expect(r.queryByText("Share")).toBeNull();
    expectNoClutter(r);
    fireEvent.press(r.getByText("Leave"));
    expect(p.onEnd).toHaveBeenCalledTimes(1);
  });

  it("starting is one line and a way out", () => {
    const p = props({ mode: "starting" });
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    expect(r.getByText("Starting a shared session…")).toBeTruthy();
    expect(r.queryByText("Try again")).toBeNull();
    expect(r.queryByText("Use nearby or Wi-Fi instead")).toBeNull();
    expectNoClutter(r);
    fireEvent.press(r.getByText("Cancel · keep my workout"));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
  });

  it("a session that could not be created says so once, with Try again", () => {
    const p = props({ mode: "start-failed" });
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    expect(r.getByText(START_FAILED_COPY)).toBeTruthy();
    expect(START_FAILED_COPY).toBe(
      "Couldn’t start a shared session. Check your connection.",
    );
    fireEvent.press(r.getByText("Try again"));
    expect(p.onRetry).toHaveBeenCalledTimes(1);
    expectNoClutter(r);
  });

  it("reconnecting is one small line over the live session", () => {
    const r = renderWithTheme(
      <TogetherOnlineSheetPresenter {...props({ reconnecting: true })} />,
    );
    expect(r.getByTestId("together-reconnecting").props.children).toBe(
      "Reconnecting…",
    );
    expect(r.getByText("End shared session")).toBeTruthy();
    r.rerender(
      <TogetherOnlineSheetPresenter
        {...props({ mode: "starting", reconnecting: true })}
      />,
    );
    expect(r.getByText("Reconnecting…")).toBeTruthy();
    expect(r.queryByText("Starting a shared session…")).toBeNull();
  });

  it("waiting to be let in names the host and cancels", () => {
    const p = props({ mode: "waiting", hostName: "Kai" });
    const r = renderWithTheme(<TogetherOnlineSheetPresenter {...p} />);
    expect(r.getByText("Waiting for Kai to let you in.")).toBeTruthy();
    fireEvent.press(r.getByText("Cancel"));
    expect(p.onCancel).toHaveBeenCalledTimes(1);
    r.rerender(<TogetherOnlineSheetPresenter {...p} hostName={undefined} />);
    expect(r.getByText("Waiting for the host to let you in.")).toBeTruthy();
  });

  it("offers Nearby only when the flag hands it a way back", () => {
    const onLocal = jest.fn();
    const r = renderWithTheme(
      <TogetherOnlineSheetPresenter
        {...props({ mode: "start-failed", onLocal })}
      />,
    );
    fireEvent.press(r.getByText("Use nearby or Wi-Fi instead"));
    expect(onLocal).toHaveBeenCalledTimes(1);
  });

  it("titles the sheet once: the workout, the host's session or Train together", () => {
    expect(togetherOnlineSheetTitle("host", "Push")).toBe("Push");
    expect(togetherOnlineSheetTitle("guest", "Push", "Kai")).toBe(
      "Kai’s session",
    );
    expect(togetherOnlineSheetTitle("waiting", "Push")).toBe("Shared session");
    expect(togetherOnlineSheetTitle("starting", "Push")).toBe("Train together");
    expect(togetherOnlineSheetTitle("start-failed", "Push")).toBe(
      "Train together",
    );
  });
});
