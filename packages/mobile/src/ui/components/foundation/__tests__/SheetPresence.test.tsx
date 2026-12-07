import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";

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

const state = (r: ReturnType<typeof render>) =>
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
