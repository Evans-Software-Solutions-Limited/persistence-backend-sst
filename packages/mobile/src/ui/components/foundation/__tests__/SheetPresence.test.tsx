import { act, fireEvent, render } from "@testing-library/react-native";
import { useEffect, useState } from "react";
import { Pressable, Text } from "react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { BottomSheet, CLOSE_SETTLE_MAX_MS } from "../BottomSheet";
import {
  SheetPresenceContext,
  useReportSheetPresence,
  useSheetPresenceHost,
} from "../SheetPresence";

/** PER-185: sheets report while open; the host knows if any is. */

function Sheet({ visible }: { visible: boolean }) {
  useReportSheetPresence(visible);
  return null;
}

function Host({ sheets }: { sheets: boolean[] }) {
  const host = useSheetPresenceHost();
  return (
    <SheetPresenceContext.Provider value={host.register}>
      <Text testID="state">{host.anyOpen ? "open" : "closed"}</Text>
      {sheets.map((v, i) => (
        <Sheet key={i} visible={v} />
      ))}
    </SheetPresenceContext.Provider>
  );
}

const state = (r: Pick<ReturnType<typeof render>, "getByTestId">) =>
  r.getByTestId("state").props.children;

it("is closed with no sheets, or only hidden ones", () => {
  expect(state(render(<Host sheets={[]} />))).toBe("closed");
  expect(state(render(<Host sheets={[false, false]} />))).toBe("closed");
});

it("is open while a sheet is visible, and closed once it hides", () => {
  const r = render(<Host sheets={[false]} />);
  r.rerender(<Host sheets={[true]} />);
  expect(state(r)).toBe("open");
  r.rerender(<Host sheets={[false]} />);
  expect(state(r)).toBe("closed");
});

it("stays open until the last of several sheets closes", () => {
  const r = render(<Host sheets={[true, true]} />);
  expect(state(r)).toBe("open");
  r.rerender(<Host sheets={[false, true]} />);
  expect(state(r)).toBe("open");
  r.rerender(<Host sheets={[false, false]} />);
  expect(state(r)).toBe("closed");
});

it("closes when an open sheet unmounts", () => {
  const r = render(<Host sheets={[true]} />);
  r.rerender(<Host sheets={[]} />);
  expect(state(r)).toBe("closed");
});

it("counts a sheet once even if its close runs twice", () => {
  let register: (() => () => void) | null = null;
  function Grab() {
    const host = useSheetPresenceHost();
    register = host.register;
    return <Text testID="state">{host.anyOpen ? "open" : "closed"}</Text>;
  }
  const r = render(<Grab />);
  let closeA: () => void = () => {};
  act(() => {
    closeA = register!();
    register!();
  });
  act(() => {
    closeA();
    closeA();
  });
  // B is still open: a double close of A must not close it too.
  expect(state(r)).toBe("open");
});

it("does nothing outside a host", () => {
  expect(() => render(<Sheet visible />)).not.toThrow();
});

/**
 * PER-185 round 3: a real <BottomSheet> stays present through its close
 * animation, until gorhom reports the closed index (-1).
 */
describe("<BottomSheet> presence through the close animation", () => {
  function SheetHost({
    visible,
    show = true,
  }: {
    visible: boolean;
    show?: boolean;
  }) {
    const host = useSheetPresenceHost();
    return (
      <SheetPresenceContext.Provider value={host.register}>
        <Text testID="state">{host.anyOpen ? "open" : "closed"}</Text>
        {show ? (
          <BottomSheet visible={visible} onClose={() => {}} title="Sheet">
            <Text>body</Text>
          </BottomSheet>
        ) : null}
      </SheetPresenceContext.Provider>
    );
  }

  /** gorhom settling on an index (the mock surfaces `onChange`). */
  const settle = (
    r: Pick<ReturnType<typeof render>, "getByTestId">,
    index: number,
  ) =>
    act(() => {
      r.getByTestId("gorhom-bottom-sheet").props.onChange(index);
    });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("stays present after visible drops, until the sheet settles closed", () => {
    const r = renderWithTheme(<SheetHost visible />);
    settle(r, 0);
    expect(state(r)).toBe("open");

    r.rerender(<SheetHost visible={false} />);
    // Still sliding down: the bar must not come back over it yet.
    expect(state(r)).toBe("open");

    settle(r, -1);
    expect(state(r)).toBe("closed");
  });

  it("a pan-down close (settles at -1, then visible drops) frees the bar", () => {
    const r = renderWithTheme(<SheetHost visible />);
    settle(r, 0);
    settle(r, -1);
    // The parent hasn't dropped `visible` yet.
    expect(state(r)).toBe("open");

    r.rerender(<SheetHost visible={false} />);
    // No second -1 follows a pan-down, so it must not wait for one.
    expect(state(r)).toBe("closed");
  });

  it("a sheet that unmounts mid-close doesn't leave the bar hidden", () => {
    const r = renderWithTheme(<SheetHost visible />);
    settle(r, 0);
    r.rerender(<SheetHost visible={false} />);
    expect(state(r)).toBe("open");

    r.rerender(<SheetHost visible={false} show={false} />);
    expect(state(r)).toBe("closed");
  });

  it("frees the bar after a fallback if gorhom never reports the close", () => {
    jest.useFakeTimers();
    const r = renderWithTheme(<SheetHost visible />);
    r.rerender(<SheetHost visible={false} />);
    expect(state(r)).toBe("open");

    act(() => {
      jest.advanceTimersByTime(CLOSE_SETTLE_MAX_MS - 1);
    });
    expect(state(r)).toBe("open");
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(state(r)).toBe("closed");
  });

  it("reopening mid-close keeps it present, and the next close waits again", () => {
    const r = renderWithTheme(<SheetHost visible />);
    settle(r, 0);
    r.rerender(<SheetHost visible={false} />);
    r.rerender(<SheetHost visible />);
    settle(r, 0);
    expect(state(r)).toBe("open");

    r.rerender(<SheetHost visible={false} />);
    expect(state(r)).toBe("open");
    settle(r, -1);
    expect(state(r)).toBe("closed");
  });

  it("a sheet that starts hidden is never present", () => {
    const r = renderWithTheme(<SheetHost visible={false} />);
    expect(state(r)).toBe("closed");
  });

  /**
   * PER-185 round 4: presence is derived during render, so it never dips in
   * the commit where `visible` drops. The host records `anyOpen` on every
   * render and counts every mount of the pinned bar, so a one-frame flash of
   * the bar (presence false for a single commit) is caught.
   */
  it("a button-driven close never commits the bar before the sheet settles", () => {
    const renders: boolean[] = [];
    let barMounts = 0;
    function Bar() {
      useEffect(() => {
        barMounts += 1;
      }, []);
      return <Text testID="bar">bar</Text>;
    }
    function Screen() {
      const host = useSheetPresenceHost();
      const [open, setOpen] = useState(false);
      renders.push(host.anyOpen);
      return (
        <SheetPresenceContext.Provider value={host.register}>
          <Pressable testID="open" onPress={() => setOpen(true)} />
          <BottomSheet visible={open} onClose={() => setOpen(false)}>
            <Pressable testID="cancel" onPress={() => setOpen(false)} />
          </BottomSheet>
          {host.anyOpen ? null : <Bar />}
        </SheetPresenceContext.Provider>
      );
    }

    const r = renderWithTheme(<Screen />);
    expect(barMounts).toBe(1);
    fireEvent.press(r.getByTestId("open"));
    settle(r, 0);
    expect(r.queryByTestId("bar")).toBeNull();

    renders.length = 0;
    fireEvent.press(r.getByTestId("cancel"));
    // Every render from the Cancel tap on keeps the bar down…
    expect(renders.length).toBeGreaterThan(0);
    expect(renders.every((open) => open)).toBe(true);
    expect(barMounts).toBe(1);
    expect(r.queryByTestId("bar")).toBeNull();

    // …until gorhom settles closed: one new mount, no flash before it.
    settle(r, -1);
    expect(r.getByTestId("bar")).toBeTruthy();
    expect(barMounts).toBe(2);
  });
});
