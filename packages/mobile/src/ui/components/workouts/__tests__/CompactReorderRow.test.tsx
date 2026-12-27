import { act, fireEvent } from "@testing-library/react-native";
import { Dimensions, StyleSheet } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { color } from "@/ui/theme/tokens";
import {
  CompactReorderRow,
  compactReorderRowHeight,
} from "../CompactReorderRow";

describe("CompactReorderRow", () => {
  // Jest's own phone has text at double size.
  const before = Dimensions.get("window");
  const textSize = (fontScale: number) =>
    act(() => Dimensions.set({ window: { ...before, fontScale } }));
  beforeEach(() => textSize(1));
  afterEach(() => act(() => Dimensions.set({ window: before })));

  it("is a FIXED height, which is what makes the drag work at all", () => {
    // The height is published to the sortable the moment the rows collapse,
    // with no layout round-trip, which is what lets the collapse land before
    // the drag activates. A row whose height had to be measured could not do
    // that.
    const { getByTestId } = renderWithTheme(
      <CompactReorderRow
        exerciseNames={["Bench Press"]}
        position={1}
        total={3}
      />,
    );

    expect(getByTestId("compact-reorder-row").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ height: 72 })]),
    );
  });

  it("caps a superset at two lines so no row can outgrow the viewport", () => {
    const { getByTestId } = renderWithTheme(
      <CompactReorderRow
        exerciseNames={["Bench Press", "Row", "Pulldown", "Curl"]}
        position={1}
        total={2}
      />,
    );

    const names = getByTestId("compact-reorder-row-names");
    expect(names.props.numberOfLines).toBe(2);
    // Every peer is named, but the row's height cannot grow with the count.
    expect(names.props.children).toContain("Bench Press");
    expect(names.props.children).toContain("Curl");
    expect(getByTestId("compact-reorder-row").props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ height: 72 })]),
    );
  });

  it("keeps the accessible move actions on its grip", () => {
    const onMove = jest.fn();
    const { getByTestId } = renderWithTheme(
      <CompactReorderRow
        exerciseNames={["Bench Press"]}
        position={2}
        total={3}
        onMove={onMove}
      />,
    );

    fireEvent(getByTestId("reorder-2"), "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });
    expect(onMove).toHaveBeenCalledWith(-1);
  });

  it("grows with the phone's text, so names can't run into the next row", () => {
    expect(compactReorderRowHeight(0.8)).toBe(72);
    expect(compactReorderRowHeight(1)).toBe(72);
    // A superset's three lines at double size: 14 + 20 + 20, twice, and gaps.
    expect(compactReorderRowHeight(2)).toBeGreaterThanOrEqual(108 + 2);
  });

  it("is flat with a line under it, and gets a box and shadow only while lifted", () => {
    const row = (lifted: boolean) => {
      const q = renderWithTheme(
        <CompactReorderRow
          exerciseNames={["Bench Press"]}
          position={1}
          total={3}
          lifted={lifted}
        />,
      );
      const style = StyleSheet.flatten(
        q.getByTestId("compact-reorder-row").props.style,
      );
      const grip = q
        .getByTestId("reorder-1")
        .findAll((n) => typeof n.props.color === "string")[0]!.props.color;
      q.unmount();
      return { style, grip };
    };

    const flat = row(false);
    expect(flat.style.backgroundColor).toBeUndefined();
    expect(flat.style.borderWidth).toBeUndefined();
    expect(flat.style.shadowOpacity).toBeUndefined();
    expect(flat.style.borderBottomWidth).toBe(1);
    expect(flat.grip).toBe(color.$text3);

    const lifted = row(true);
    expect(lifted.style).toMatchObject({
      height: 72,
      backgroundColor: color.$surface,
      borderWidth: 1,
      shadowOpacity: 0.6,
    });
    expect(lifted.grip).toBe(color.$primary);
  });

  it("is filled only while another row slides out from under it", () => {
    const cover = (props: { covering?: boolean; lifted?: boolean }) => {
      const q = renderWithTheme(
        <CompactReorderRow
          exerciseNames={["Squat"]}
          position={2}
          total={2}
          {...props}
        />,
      );
      const found = q.queryByTestId("compact-reorder-row-cover");
      const style = found && StyleSheet.flatten(found.props.style);
      q.unmount();
      return style;
    };
    expect(cover({ covering: true })).toMatchObject({
      backgroundColor: color.$bg,
      left: -16,
      right: -16,
    });
    expect(cover({})).toBeNull();
    // A lifted row has its own box.
    expect(cover({ covering: true, lifted: true })).toBeNull();
  });

  it("marks a superset with a line down the side, a lone exercise without", () => {
    const line = "compact-reorder-row-superset-line";
    const pair = renderWithTheme(
      <CompactReorderRow
        exerciseNames={["Leg Press", "Lunge"]}
        position={1}
        total={2}
        lifted
      />,
    );
    // Clear of the lifted row's round corners.
    expect(
      StyleSheet.flatten(pair.getByTestId(line).props.style),
    ).toMatchObject({ width: 3, top: 12, backgroundColor: color.$primary });
    pair.unmount();
    const single = renderWithTheme(
      <CompactReorderRow exerciseNames={["Squat"]} position={1} total={2} />,
    );
    expect(single.queryByTestId(line)).toBeNull();
  });
});
