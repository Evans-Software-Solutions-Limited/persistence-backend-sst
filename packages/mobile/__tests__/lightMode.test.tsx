import { StyleSheet, Text, View } from "react-native";
import type { ReactElement } from "react";
import Svg, { Circle, Line, Path } from "react-native-svg";

import {
  Btn,
  Card,
  HeaderTabStrip,
  Segmented,
  SubTabs,
} from "@/ui/components/foundation";
import { Button } from "@/ui/components/Button";
import {
  HeaderAvatar,
  HeaderIconButton,
  HeaderTextButton,
} from "@/ui/components/foundation/HeaderBar";
import { ScreenGlow } from "@/ui/components/foundation/ScreenGlow";
import { IconBell, IconPlus } from "@/ui/components/icons";
import { LoadingSpinner } from "@/ui/components/LoadingSpinner";
import { BodyHistoryPresenter } from "@/ui/presenters/BodyHistoryPresenter";
import { HistoryList } from "@/ui/presenters/history/HistoryList";
import {
  bodyHistoryView,
  stepsHistoryView,
} from "@/ui/presenters/history/historyViews";
import { LanguagePresenter } from "@/ui/presenters/LanguagePresenter";
import { StepsHistoryPresenter } from "@/ui/presenters/StepsHistoryPresenter";
import { darkColours, lightColours } from "@/ui/theme/colours";
import { darkColoursIn, renderInLight, renderWithTheme } from "./test-utils";

const noop = () => undefined;
const now = new Date(2026, 11, 16, 9);
const styleOf = (node: { props: Record<string, unknown> }) =>
  StyleSheet.flatten(node.props.style as object) as Record<string, unknown>;

const TONES = [
  "primary",
  "gold",
  "trainer",
  "ember",
  "success",
  "error",
] as const;

describe("darkColoursIn", () => {
  it("names a colour that stayed dark, wherever it is", () => {
    const view = renderInLight(
      <View testID="box" style={[{ borderColor: darkColours.$surface2 }]}>
        <Text style={{ color: "#c2c2ce" }}>x</Text>
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([
      expect.stringMatching(/box, style\.borderColor: \$\w+ #1A1D29/),
      expect.stringMatching(/box, style\.color: \$\w+ #C2C2CE/),
    ]);
  });

  it("sees a bright fill used for words or lines, and not as a fill", () => {
    const view = renderInLight(
      <View testID="box" style={{ backgroundColor: lightColours.$gold }}>
        <Text style={{ color: lightColours.$gold }}>x</Text>
        <IconBell color={darkColours.$primary} />
      </View>,
    );
    const found = darkColoursIn(view);
    expect(found[0]).toMatch(/style\.color: \$gold/);
    expect(found.slice(1).join()).toMatch(/stroke: \$\w+ #22D3EE/);
    expect(found.join()).not.toMatch(/backgroundColor/);
  });

  it("sees dark's page behind or around something, and not as ink", () => {
    const { $bg } = darkColours;
    const wrong = renderInLight(
      <View testID="box" style={{ backgroundColor: $bg }}>
        <Svg>
          <Circle r={4} fill={lightColours.$primaryLine} stroke={$bg} />
        </Svg>
      </View>,
    );
    expect(darkColoursIn(wrong)).toEqual([
      "View in box, style.backgroundColor: $bg #0A0B12",
      "View in box, stroke: $bg #0A0B12",
    ]);
    const right = renderInLight(
      <View style={{ backgroundColor: lightColours.$gold }}>
        <Text style={{ color: lightColours.$ink }}>x</Text>
        <IconBell color={lightColours.$ink} />
      </View>,
    );
    expect(darkColoursIn(right)).toEqual([]);
  });

  it("tells a ring around a point from ink's own strokes", () => {
    const { $ink, $primary, $primaryLine } = lightColours;
    const draw = (shape: ReactElement) =>
      darkColoursIn(renderInLight(<Svg>{shape}</Svg>)).filter((found) =>
        found.includes("stroke"),
      );
    for (const ink of [
      <Line key="line" x1={0} x2={9} stroke={$ink} />,
      <Path key="none" d="M0 0h9" fill="none" stroke={$ink} />,
      <Path key="clear" d="M0 0h9" fill="transparent" stroke={$ink} />,
      <IconBell key="icon" color={$ink} />,
      <IconBell key="filled" color={$ink} fill={$ink} />,
      // What the real library passes on for a fill nobody set.
      <Circle
        key="unset"
        r={4}
        fill={{ type: 0, payload: 0xff000000 } as never}
        stroke={$ink}
      />,
    ])
      expect(draw(ink)).toEqual([]);
    const ring = darkColours.$bg;
    for (const fill of [
      $primary,
      $primaryLine,
      "rgba(10,125,155,0.5)",
      "url(#g)",
      { type: 1, brushRef: "g" } as never,
    ])
      expect(draw(<Circle r={4} fill={fill} stroke={ring} />)).toEqual([
        "View in the screen, stroke: $bg #0A0B12",
      ]);
  });

  it("sees svg colours", () => {
    const view = renderInLight(<IconBell color={darkColours.$text2} />);
    expect(darkColoursIn(view)).not.toEqual([]);
  });
});

describe("the converted screens in light", () => {
  it("Language has nothing dark left", () => {
    const view = renderInLight(
      <LanguagePresenter
        languages={["en", "de"]}
        selected="de"
        onChoose={noop}
        switched
        offline
        toast="Language changed"
        onBack={noop}
      />,
    );
    expect(view.getByText("Language changed")).toBeTruthy();
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("Steps history has nothing dark left, chart included", () => {
    const days = Array.from({ length: 30 }, (_, i) => ({
      day: `2026-12-${String(i + 1).padStart(2, "0")}`,
      steps: 5000 + i * 200,
    })).slice(0, 16);
    const view = renderInLight(
      <StepsHistoryPresenter
        range="1m"
        status="ready"
        view={stepsHistoryView(days, { range: "1m", goal: 8000, now })}
        hasAny
        onRangeChange={noop}
        onBack={noop}
        onRetry={noop}
        onConnect={noop}
      />,
    );
    expect(view.getAllByTestId("history-chart-bar").length).toBeGreaterThan(10);
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("Weight history has nothing dark left, line included", () => {
    const points = [40, 26, 14, 5, 2].map((ago, i) => {
      const d = new Date(2026, 11, 16 - ago);
      return {
        id: `m${i}`,
        date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
        weightKg: 82 - i * 0.4,
        bodyFat: null,
      };
    });
    const view = renderInLight(
      <BodyHistoryPresenter
        metric="weight"
        range="3m"
        view={bodyHistoryView(points, {
          metric: "weight",
          weightUnit: "kg",
          range: "3m",
          now,
        })}
        hasEntries
        isLoading={false}
        isRefreshing={false}
        error={null}
        onRangeChange={noop}
        onBack={noop}
        onRefresh={noop}
      />,
    );
    expect(view.getByTestId("history-chart-line")).toBeTruthy();
    expect(darkColoursIn(view)).toEqual([]);
  });
});

it("a history row's source has nothing dark left", () => {
  const view = renderInLight(
    <HistoryList
      testID="list"
      rowTestID={(row) => row.key}
      sections={[
        {
          key: "all",
          title: null,
          rows: [{ key: "a", date: "1 Dec", sub: "Apple Health", value: "80" }],
        },
      ]}
    />,
  );
  expect(view.getByText("Apple Health")).toBeTruthy();
  expect(darkColoursIn(view)).toEqual([]);
});

describe("the shared parts in light", () => {
  it.each(TONES)("a %s button has nothing dark left", (tone) => {
    const view = renderInLight(
      <>
        {(["filled", "outline", "ghost", "soft"] as const).map((variant) => (
          <Btn
            key={variant}
            variant={variant}
            tone={tone}
            icon={<IconPlus />}
            onPress={noop}
          >
            {variant}
          </Btn>
        ))}
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("the header's parts have nothing dark left", () => {
    const tabs = [
      { id: "a", label: "A", badge: { count: 2, label: "2 new" } },
      { id: "b", label: "B" },
    ];
    const strip = { tabs, value: "a", onChange: noop };
    const view = renderInLight(
      <>
        <HeaderTabStrip {...strip} accent="trainer" />
        <HeaderTabStrip {...strip} />
        <SubTabs {...strip} />
        <HeaderAvatar initials="AB" accent="trainer" onPress={noop} />
        <HeaderAvatar initials="AB" onPress={noop} />
        <HeaderIconButton icon={IconBell} label="x" badge={3} onPress={noop} />
        <HeaderTextButton label="Save" onPress={noop} />
        <HeaderTextButton label="Save" tone="trainer" onPress={noop} />
        <HeaderTextButton label="Skip" tone="quiet" onPress={noop} />
        <ScreenGlow tone="athlete" />
        <ScreenGlow tone="coach" />
        <LoadingSpinner />
        <LoadingSpinner size="xs" color={lightColours.$ink} />
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("the older button keeps dark words on its solid fills", () => {
    const view = renderInLight(
      <>
        {(["primary", "secondary", "outline", "ghost", "danger"] as const).map(
          (variant) => (
            <Button
              key={variant}
              label={variant}
              variant={variant}
              onPress={noop}
            />
          ),
        )}
        <Button label="busy" isLoading onPress={noop} />
        <Button label="busy" isLoading variant="ghost" onPress={noop} />
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
    expect(styleOf(view.getByText("primary")).color).toBe(darkColours.$ink);
    expect(styleOf(view.getByText("danger")).color).toBe(darkColours.$ink);
  });

  it("cards are white with a soft shadow, and gold ones don't glow", () => {
    const view = renderInLight(
      <>
        <Card testID="plain">x</Card>
        <Card testID="cyan" glow="primary">
          x
        </Card>
        <Card testID="gold" glow="gold">
          x
        </Card>
        <Card testID="trainer" glow="trainer">
          x
        </Card>
        <Card testID="ember" accent="ember">
          x
        </Card>
      </>,
    );
    expect(darkColoursIn(view)).toEqual([]);
    const shadow = (id: string) => {
      const { shadowColor, shadowOpacity } = styleOf(view.getByTestId(id));
      return [shadowColor, shadowOpacity];
    };
    expect(styleOf(view.getByTestId("plain")).backgroundColor).toBe("#FFFFFF");
    expect(shadow("plain")).toEqual(["rgb(16,20,38)", 0.1]);
    expect(shadow("cyan")).toEqual(["rgb(10,125,155)", 0.26]);
    expect(shadow("trainer")).toEqual(["rgb(109,40,217)", 0.26]);
    expect(shadow("gold")).toEqual(shadow("plain"));
  });

  it("a switcher lifts the chosen option in light and only then", () => {
    const seg = (
      <Segmented
        options={["One", "Two"]}
        value="One"
        onChange={noop}
        accent="gold"
      />
    );
    const light = renderInLight(seg);
    expect(darkColoursIn(light)).toEqual([]);
    expect(JSON.stringify(light.toJSON())).toContain('"shadowRadius":1.5');
    expect(JSON.stringify(renderWithTheme(seg).toJSON())).not.toContain(
      "shadowRadius",
    );
  });
});
