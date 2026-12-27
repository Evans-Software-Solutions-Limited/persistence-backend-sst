import { PButton } from "../PButton";
import { QuickActionsPanelPresenter } from "../QuickActionsPanelPresenter";
import { IconDumbbell } from "@/ui/components/icons";
import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";

const noop = () => undefined;
const rows = [
  {
    id: "a",
    icon: IconDumbbell,
    title: "Start",
    subtitle: "A saved one",
    isNew: true,
    onPress: noop,
  },
  {
    id: "b",
    icon: IconDumbbell,
    title: "Push A",
    startLabel: "Start Push A",
    disabled: true,
    onPress: noop,
  },
];
const running = {
  eyebrow: "Running",
  title: "Push A",
  elapsed: "12:04",
  detail: "3 of 5",
  button: "Open",
  note: "Finish first.",
  onOpen: noop,
};

const button = (mode: "athlete" | "coach", open: boolean) => (
  <PButton
    mode={mode}
    open={open}
    elapsed={open ? null : "12:04"}
    shown={{ value: open ? 1 : 0 } as never}
    onPress={noop}
  />
);

describe("quick actions in light", () => {
  it.each(["athlete", "coach"] as const)(
    "the %s panel and P draw no dark-only colour",
    (mode) => {
      const view = renderInLight(
        <>
          <QuickActionsPanelPresenter
            mode={mode}
            running={running}
            rows={rows}
            maxHeight={600}
            modeSwitch={{ to: "coach", onPress: noop }}
            open
          />
          {button(mode, false)}
          {button(mode, true)}
        </>,
      );
      expect(darkColoursIn(view)).toEqual([]);
    },
  );

  it.each(["loading", "failed", "none", "list"] as const)(
    "the %s workouts page draws no dark-only colour",
    (state) => {
      const view = renderInLight(
        <QuickActionsPanelPresenter
          mode="athlete"
          running={null}
          rows={[]}
          maxHeight={600}
          workouts={{
            state,
            rows:
              state === "list"
                ? [{ id: "w", title: "A", subtitle: "B", onPress: noop }]
                : [],
            onCreate: noop,
            onRetry: noop,
            onSeeAll: noop,
            onBack: noop,
          }}
          open
        />,
      );
      expect(darkColoursIn(view)).toEqual([]);
    },
  );

  it("keeps the dark coach ink and tile", () => {
    const view = renderWithTheme(
      <QuickActionsPanelPresenter
        mode="coach"
        running={running}
        rows={rows}
        maxHeight={600}
        open
      />,
    );
    const drawn = JSON.stringify(view.toJSON());
    expect(drawn).toContain("#1E1236");
    expect(drawn).toContain("rgba(167,139,250,0.14)");
  });
});
