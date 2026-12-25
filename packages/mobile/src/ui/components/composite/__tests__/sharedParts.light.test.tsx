import { StyleSheet, Text, View } from "react-native";
import { renderHook } from "@testing-library/react-native";

import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";
import { IconDumbbell, IconPlus } from "../../icons";
import { darkColours, lightColours } from "../../../theme/colours";
import { CoachAttribution } from "../CoachAttribution";
import {
  FLAT_HAIRLINE,
  FlatRow,
  type FlatTone,
  InitialsDisc,
  OutlineButton,
  PageButton,
  PillButton,
  PlayButton,
  RowIcon,
  SectionHeading,
  ShowAllRow,
  StatStrip,
  SubTabs,
  TextAction,
  useFlatHairline,
} from "../Flat";
import { HabitTile, type HabitTone } from "../HabitTile";
import { PRCard } from "../PRCard";
import { ProgrammeCard } from "../ProgrammeCard";
import { SearchBar } from "../SearchBar";
import { SwipeToRemove } from "../SwipeToRemove";
import { WorkoutCarouselCard } from "../WorkoutCarouselCard";

const noop = () => undefined;
const TONES: FlatTone[] = [
  "primary",
  "trainer",
  "gold",
  "ember",
  "danger",
  "success",
  "neutral",
  "muted",
];
const HABIT_TONES: HabitTone[] = [
  "primary",
  "gold",
  "trainer",
  "ember",
  "success",
];

const flat = (
  <View>
    <SectionHeading
      title="Today"
      meta={2}
      link={{ label: "All", onPress: noop }}
    />
    <SectionHeading
      title="Off"
      link={{ label: "Off", onPress: noop, disabled: true }}
    />
    <SubTabs options={["a", "b"]} value="a" onChange={noop} />
    {TONES.map((tone) => (
      <View key={tone}>
        <RowIcon tone={tone} icon={IconDumbbell} />
        <PlayButton tone={tone} label={tone} onPress={noop} />
        <TextAction tone={tone} onPress={noop}>
          {tone}
        </TextAction>
      </View>
    ))}
    <FlatRow
      title="Row"
      eyebrow="E"
      detail="d"
      detailTone="warning"
      titleTone="primary"
      leading={<InitialsDisc initials="AB" />}
      onPress={noop}
    />
    <PillButton onPress={noop}>Fill in</PillButton>
    <ShowAllRow onPress={noop}>All</ShowAllRow>
    <StatStrip
      testID="s"
      cells={[
        { key: "a", value: "1", unit: "%", label: "A", window: "Week" },
        { key: "b", value: "2", label: "B" },
      ]}
    />
    <OutlineButton icon={IconPlus} onPress={noop}>
      Add
    </OutlineButton>
    {(["primary", "soft", "danger", "outline"] as const).map((look) => (
      <PageButton key={look} look={look} icon={IconPlus} onPress={noop}>
        {look}
      </PageButton>
    ))}
    <PageButton disabled onPress={noop}>
      off
    </PageButton>
  </View>
);

describe("shared composite parts in light", () => {
  it("draws the flat layout with no dark colours", () => {
    expect(darkColoursIn(renderInLight(flat))).toEqual([]);
  });

  it("edges the solid page buttons in light only", () => {
    const button = (
      <PageButton testID="b" onPress={noop}>
        Go
      </PageButton>
    );
    const outlines = (view: ReturnType<typeof renderWithTheme>) =>
      view.UNSAFE_root.findAll((n) => typeof n.type === "string")
        .map((n) => StyleSheet.flatten(n.props.style)?.outlineColor)
        .filter(Boolean);
    expect(outlines(renderInLight(button))).toContain(
      lightColours.$primaryEdge,
    );
    expect(outlines(renderWithTheme(button))).toEqual([]);
  });

  it("keeps the old hairline and gives converted code one that follows", () => {
    expect(FLAT_HAIRLINE).toBe("rgba(255,255,255,0.07)");
    const { result } = renderHook(() => useFlatHairline());
    expect(result.current).toBe(FLAT_HAIRLINE);
  });

  it("draws every habit tile with no dark colours", () => {
    const view = renderInLight(
      <View>
        {HABIT_TONES.map((tone) => (
          <View key={tone}>
            {(["done", "today", "missed", "locked"] as const).map((state) => (
              <HabitTile key={state} state={state} tone={tone} />
            ))}
            <HabitTile state="done" tone={tone} current />
            <HabitTile state="done" tone={tone} count={3} />
            <HabitTile state="today" tone={tone} plus onPress={noop} />
            <HabitTile state="done" tone={tone} plus />
          </View>
        ))}
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("draws the cards, attribution and search with no dark colours", () => {
    const view = renderInLight(
      <View>
        <CoachAttribution name="Sam" />
        <CoachAttribution name="Sam" variant="banner" />
        <PRCard exerciseName="Bench" value={1} unit="kg" delta="+1" date="d" />
        <PRCard exerciseName="Row" value={1} unit="kg" date="d" loading />
        <ProgrammeCard
          programName="P"
          week={2}
          totalWeeks={4}
          coachName="Sam"
          onPress={noop}
          testID="p"
        />
        <ProgrammeCard programName="P" week={1} totalWeeks={null} />
        <SearchBar
          placeholder="Search"
          value="x"
          onChangeText={noop}
          trailing={<Text>f</Text>}
        />
        <WorkoutCarouselCard
          title="T"
          mins={1}
          sub="s"
          chips={["c"]}
          coachAssigned
          primary
          onPress={noop}
        />
        <WorkoutCarouselCard title="T" mins={1} sub="s" chips={[]} loading />
      </View>,
    );
    expect(darkColoursIn(view)).toEqual([]);
  });

  it("draws a swipeable row with no dark colours", () => {
    const view = renderInLight(
      <SwipeToRemove
        label="Remove"
        accessibilityLabel="Remove row"
        onRemove={noop}
        testID="swipe"
      >
        <Text>row</Text>
      </SwipeToRemove>,
    );
    expect(darkColoursIn(view)).toEqual([]);
    expect(darkColours.$onDanger.toLowerCase()).toBe("#ffffff");
  });
});
