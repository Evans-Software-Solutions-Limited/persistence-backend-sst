import {
  ChoiceChips,
  DayChips,
  EditedElsewhere,
  EyebrowHead,
  FieldButton,
  FieldInput,
  InDevelopment,
  LinkButton,
  ListRow,
  OfflineNote,
  SectionHead,
  SegRow,
  StatusPill,
  ToggleRow,
} from "../kit";
import {
  darkColoursIn,
  renderInLight,
  renderWithTheme,
} from "../../../../../__tests__/test-utils";

const noop = () => undefined;
const options = [
  { value: "a", label: "A" },
  { value: "b", label: "B" },
];

const everything = (
  <>
    <SectionHead title="Check-ins" onAdd={noop} />
    <EyebrowHead title="Habits" onAdd={noop} />
    <ListRow title="Sam" subtitle="Overdue" subtitleTone="warn" />
    <ListRow title="Ellie" onPress={noop} />
    {(["done", "waiting", "paused", "review"] as const).map((tone) => (
      <StatusPill key={tone} tone={tone} text={tone} />
    ))}
    <InDevelopment title="Programmes" />
    <EditedElsewhere onDismiss={noop} />
    <OfflineNote />
    <SegRow label="Every" value="a" options={options} onChange={noop} />
    <DayChips value={2} onChange={noop} />
    <ChoiceChips label="Every" value="a" options={options} onChange={noop} />
    <FieldButton accessibilityLabel="Date">Monday</FieldButton>
    <FieldInput value="" accessibilityLabel="Note" onChangeText={noop} />
    <LinkButton onPress={noop}>Add</LinkButton>
    <LinkButton onPress={noop} disabled>
      Add
    </LinkButton>
    <ToggleRow label="On" value onChange={noop} />
    <ToggleRow label="Off" value={false} onChange={noop} />
  </>
);

describe("coach form parts in light", () => {
  it("draws no dark-only colour", () => {
    expect(darkColoursIn(renderInLight(everything))).toEqual([]);
  });

  it("keeps the dark pill and field colours", () => {
    const v = renderWithTheme(everything);
    expect(v.getByLabelText("Note").props.placeholderTextColor).toBe("#5C5C68");
    const drawn = JSON.stringify(v.toJSON());
    expect(drawn).toContain("rgba(251,191,36,0.12)");
    expect(drawn).toContain("#C4B5FD");
  });
});
