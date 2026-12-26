import { act, fireEvent, within } from "@testing-library/react-native";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  mockRowHeight,
  mockSortableList,
  reorderableTestApi,
} from "../../../../../__tests__/reorderable-test-api";
import { color } from "@/ui/theme/tokens";
import { CompactReorderRow } from "../CompactReorderRow";
import { ReorderableList, SETTLE_MS, SPRING_MS } from "../ReorderableList";

/**
 * What can honestly be tested here, and what cannot.
 *
 * `react-native-reanimated-dnd` is mocked (it reaches
 * `react-native-worklets`' native module at import time), so the gesture, the
 * row geometry and the auto-scroll are invisible from jest. Those are the
 * device gate: `specs/milestones/REORDER-REBUILD/SMOKE_TEST.md`.
 *
 * What IS provable here is what this component owns: one row per item, the
 * drag attached to the handle the row passes back, every row laid out at the
 * one fixed height, and a drop mapped to the right id, index and order —
 * including that a pan which never activated commits nothing.
 */

type Row = { id: string; label: string };

const ROWS: Row[] = [
  { id: "a", label: "A" },
  { id: "b", label: "B" },
  { id: "c", label: "C" },
];

function renderList(data: Row[] = ROWS) {
  const onReorder = jest.fn();
  const result = renderWithTheme(
    <ReorderableList<Row>
      testID="list"
      data={data}
      rowHeight={84}
      onReorder={onReorder}
      renderRow={(row, { index, wrapHandle, lifted, covering }) => (
        <View testID={`row-${row.id}`}>
          {wrapHandle(<Text testID={`grip-${row.id}`}>⠿</Text>)}
          <Text>{`${index + 1}. ${row.label}`}</Text>
          {lifted ? <Text>{`${row.label} is lifted`}</Text> : null}
          {covering ? <Text>{`${row.label} is covering`}</Text> : null}
        </View>
      )}
    />,
  );
  return { onReorder, ...result };
}

describe("ReorderableList", () => {
  it("renders one row per item, each with the drag on the handle it passed back", () => {
    const { getByTestId, getByText } = renderList();

    ROWS.forEach((row, index) => {
      expect(getByTestId(`sortable-item-${row.id}`)).toBeTruthy();
      // The drag target wraps the row's own grip, nothing else in the row.
      const handle = getByTestId(`sortable-handle-${row.id}`);
      expect(handle.findByProps({ testID: `grip-${row.id}` })).toBeTruthy();
      expect(getByText(`${index + 1}. ${row.label}`)).toBeTruthy();
    });
  });

  it("lays every row out at the one fixed height", () => {
    // No measuring: the library is told the height up front, which is what
    // keeps a drag anchored to where the rows really are.
    renderList();

    expect(mockRowHeight("a", 0)).toBe(84);
    expect(mockRowHeight("c", 2)).toBe(84);
  });

  it("commits the moved id, its new index and the whole order", () => {
    const { onReorder } = renderList();

    reorderableTestApi.dragStart("a");
    reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });

    expect(onReorder).toHaveBeenCalledWith("a", 2, ["b", "c", "a"]);
  });

  it("commits nothing when a row is dropped where it started", () => {
    const { onReorder } = renderList();

    reorderableTestApi.dragStart("b");
    reorderableTestApi.drop("b", 1, { a: 0, b: 1, c: 2 });

    expect(onReorder).not.toHaveBeenCalled();
  });

  it("lifts only the row being dragged, and only until it has landed", () => {
    jest.useFakeTimers();
    try {
      const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
      const q = renderList();
      const up = () => q.queryAllByText(/is lifted/).length;
      expect(up()).toBe(0);

      reorderableTestApi.dragStart("b");
      expect(up()).toBe(1);
      expect(q.getByText("B is lifted")).toBeTruthy();
      expect(q.queryByText(/is covering/)).toBeNull();

      // The order commits at once; the box stays while the row slides home.
      reorderableTestApi.drop("b", 0, { a: 1, b: 0, c: 2 });
      expect(q.onReorder).toHaveBeenCalledWith("b", 0, ["b", "a", "c"]);
      wait(SETTLE_MS - 1);
      expect(up()).toBe(1);
      wait(1);
      expect(up()).toBe(0);

      // A drag that went nowhere still lands. Picked
      // up again on its way, the row isn't put down by the first drop.
      reorderableTestApi.dragStart("c");
      reorderableTestApi.drop("c", 2);
      wait(100);
      reorderableTestApi.dragStart("c");
      wait(SETTLE_MS * 2);
      expect(up()).toBe(1);
      reorderableTestApi.drop("c", 2);
      wait(SETTLE_MS);
      expect(up()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("covers a landing row with the two rows after its NEW place", () => {
    jest.useFakeTimers();
    try {
      const Live = () => {
        const [rows, setRows] = useState(ROWS);
        return (
          <ReorderableList
            data={rows}
            rowHeight={84}
            onReorder={(_id, _to, ids) =>
              setRows(ids.map((id) => ROWS.find((r) => r.id === id)!))
            }
            renderRow={(row, { covering }) => (
              <Text testID="row">{`${row.label}${covering ? " covers" : ""}`}</Text>
            )}
          />
        );
      };
      const q = renderWithTheme(<Live />);
      const rows = () => q.getAllByTestId("row").map((r) => r.props.children);
      const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

      // Down one: B is before it now, so only C can be over it.
      reorderableTestApi.dragStart("a");
      expect(rows()).toEqual(["A", "B", "C"]);
      reorderableTestApi.drop("a", 1, { b: 0, a: 1, c: 2 });
      expect(rows()).toEqual(["B", "A", "C covers"]);
      wait(SETTLE_MS);
      expect(rows()).toEqual(["B", "A", "C"]);

      // To the end: nothing is after it.
      reorderableTestApi.dragStart("b");
      reorderableTestApi.drop("b", 2, { a: 0, c: 1, b: 2 });
      expect(rows()).toEqual(["A", "C", "B"]);
      wait(SETTLE_MS);

      // To the top: both others may still be sliding down.
      reorderableTestApi.dragStart("b");
      reorderableTestApi.drop("b", 0, { b: 0, a: 1, c: 2 });
      expect(rows()).toEqual(["B", "A covers", "C covers"]);

      // Picked up again on its way: it's on top, so nothing needs a fill.
      wait(100);
      reorderableTestApi.dragStart("b");
      expect(rows()).toEqual(["B", "A", "C"]);
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps the row that landed last covered when two land close together", () => {
    jest.useFakeTimers();
    try {
      const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
      const q = renderList();
      reorderableTestApi.dragStart("a");
      reorderableTestApi.drop("a", 0);
      wait(200);
      reorderableTestApi.dragStart("b");
      reorderableTestApi.drop("b", 1);
      wait(100);
      // A has landed; B is still on its way.
      expect(q.queryByText("A is lifted")).toBeNull();
      expect(q.getByText("B is lifted")).toBeTruthy();
      expect(q.getByText("C is covering")).toBeTruthy();
      wait(200);
      expect(q.queryByText(/is lifted|is covering/)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("fills the row on top while two trade places without a drag", () => {
    jest.useFakeTimers();
    try {
      const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
      const [a, b, c] = ROWS as [Row, Row, Row];
      const list = (data: Row[]) => (
        <ReorderableList
          data={data}
          rowHeight={84}
          onReorder={jest.fn()}
          renderRow={(row, { lifted, covering }) => (
            <Text testID="row">
              {`${row.label}${lifted ? " lifted" : ""}${covering ? " covers" : ""}`}
            </Text>
          )}
        />
      );
      const q = renderWithTheme(list([a, b, c]));
      const rows = () => q.getAllByTestId("row").map((r) => r.props.children);
      expect(rows()).toEqual(["A", "B", "C"]);

      // A moves down (or B moves up, which is the same swap): A is on top.
      q.rerender(list([b, a, c]));
      expect(rows()).toEqual(["B", "A covers", "C"]);

      // A second move before the first has settled starts the wait again.
      wait(SPRING_MS - 1);
      q.rerender(list([b, c, a]));
      expect(rows()).toEqual(["B", "C", "A covers"]);
      wait(SPRING_MS - 1);
      expect(rows()).toEqual(["B", "C", "A covers"]);
      wait(1);
      expect(rows()).toEqual(["B", "C", "A"]);

      // The same rows again is not a move.
      q.rerender(list([{ ...b }, { ...c }, { ...a }]));
      expect(rows()).toEqual(["B", "C", "A"]);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ["Move up", 2, "decrement"],
    ["Move down", 1, "increment"],
  ])("%s with VoiceOver never prints two names together", (_, from, action) => {
    jest.useFakeTimers();
    try {
      const Live = () => {
        const [rows, setRows] = useState(ROWS);
        return (
          <ReorderableList
            data={rows}
            rowHeight={84}
            onReorder={jest.fn()}
            renderRow={(row, { index, ...props }) => (
              <CompactReorderRow
                exerciseNames={[row.label]}
                position={index + 1}
                total={rows.length}
                onMove={(direction) => {
                  const next = rows.filter((r) => r !== row);
                  next.splice(index + direction, 0, row);
                  setRows(next);
                }}
                {...props}
              />
            )}
          />
        );
      };
      const q = renderWithTheme(<Live />);
      const row = (id: string) => within(q.getByTestId(`sortable-item-${id}`));
      fireEvent(q.getByTestId(`reorder-${from}`), "accessibilityAction", {
        nativeEvent: { actionName: action },
      });

      // A and B trade places. A ends up lower, so it's drawn over B.
      expect(q.getAllByTestId("compact-reorder-row-cover")).toHaveLength(1);
      const cover = row("a").getByTestId("compact-reorder-row-cover");
      expect(StyleSheet.flatten(cover.props.style).backgroundColor).toBe(
        color.$bg,
      );
      act(() => jest.advanceTimersByTime(SPRING_MS));
      expect(q.queryByTestId("compact-reorder-row-cover")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("leaves the library's positions alone when the order changes mid-drag", () => {
    const list = (data: typeof ROWS) => (
      <ReorderableList
        data={data}
        rowHeight={84}
        onReorder={jest.fn()}
        renderRow={(row) => <Text>{row.label}</Text>}
      />
    );
    const [a, b, c] = ROWS as [Row, Row, Row];
    const q = renderWithTheme(list([a, b, c]));
    const at = () => mockSortableList.positions!.value;
    expect(at()).toEqual({ a: 0, b: 1, c: 2 });

    reorderableTestApi.dragStart("a");
    q.rerender(list([b, a, c]));
    expect(at()).toEqual({ a: 0, b: 1, c: 2 });

    // Outside a drag it follows the rendered order.
    reorderableTestApi.drop("a", 1);
    q.rerender(list([c, b, a]));
    expect(at()).toEqual({ c: 0, b: 1, a: 2 });
  });

  it("commits nothing for a pan that never activated", () => {
    // Gesture Handler finalizes FAILED and CANCELLED pans too, and the
    // library forwards those as drops: a tap on the handle, or a scroll
    // swipe that started there.
    const { onReorder } = renderList();

    reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });

    expect(onReorder).not.toHaveBeenCalled();
  });

  it("commits each drag once, so a second drag needs its own start", () => {
    const { onReorder } = renderList();

    reorderableTestApi.dragStart("a");
    reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });
    reorderableTestApi.drop("a", 1, { a: 1, b: 0, c: 2 });

    expect(onReorder).toHaveBeenCalledTimes(1);
  });

  it("re-renders rows in a new order passed from outside a drag", () => {
    // A VoiceOver Move up / Move down changes the order without a drag; the
    // rows must follow it.
    const { getByText, rerender } = renderList();
    rerender(
      <ReorderableList<Row>
        testID="list"
        data={[ROWS[1]!, ROWS[0]!, ROWS[2]!]}
        rowHeight={84}
        onReorder={jest.fn()}
        renderRow={(row, { index, wrapHandle }) => (
          <View testID={`row-${row.id}`}>
            {wrapHandle(<Text>⠿</Text>)}
            <Text>{`${index + 1}. ${row.label}`}</Text>
          </View>
        )}
      />,
    );

    expect(getByText("1. B")).toBeTruthy();
    expect(getByText("2. A")).toBeTruthy();
  });

  describe("a second finger on another grip during a drag", () => {
    it("can't start one, until the first row is dropped", () => {
      renderList();
      const can = () => ROWS.map(({ id }) => reorderableTestApi.canDrag(id));
      expect(can()).toEqual([true, true, true]);

      reorderableTestApi.dragStart("a");
      expect(can()).toEqual([true, false, false]);

      reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });
      expect(can()).toEqual([true, true, true]);
    });

    it("lifted again, doesn't end or lose the first drag", () => {
      const { onReorder, getByText } = renderList();

      reorderableTestApi.dragStart("a");
      // Its touch fails, and the library reports that as a drop, with the
      // places the first row has already moved.
      reorderableTestApi.drop("b", 0, { a: 1, b: 0, c: 2 });
      expect(onReorder).not.toHaveBeenCalled();
      expect(getByText("A is lifted")).toBeTruthy();

      reorderableTestApi.drop("a", 2, { a: 2, b: 0, c: 1 });
      expect(onReorder).toHaveBeenCalledTimes(1);
      expect(onReorder).toHaveBeenCalledWith("a", 2, ["b", "c", "a"]);
    });

    it("held at the same moment, leaves the first row in charge", () => {
      const { onReorder, getByText, queryByText } = renderList();

      reorderableTestApi.dragStart("a");
      reorderableTestApi.dragStart("c");
      expect(getByText("A is lifted")).toBeTruthy();
      expect(queryByText("C is lifted")).toBeNull();
      reorderableTestApi.drop("c", 2, { a: 0, b: 1, c: 2 });

      reorderableTestApi.drop("a", 1, { a: 1, b: 0, c: 2 });
      expect(onReorder).toHaveBeenCalledTimes(1);
      expect(onReorder).toHaveBeenCalledWith("a", 1, ["b", "a", "c"]);

      // And the next drag works as usual.
      reorderableTestApi.dragStart("c");
      reorderableTestApi.drop("c", 0, { c: 0, b: 1, a: 2 });
      expect(onReorder).toHaveBeenLastCalledWith("c", 0, ["c", "b", "a"]);
    });

    // Any upward drift moves a row a whole place, before its drag is off.
    describe("that moved its own row first", () => {
      const places = () => mockSortableList.positions?.value;

      it("goes back at once, and only the first move is saved", () => {
        const { onReorder } = renderList();
        reorderableTestApi.dragStart("a");
        reorderableTestApi.dragStart("c");
        reorderableTestApi.drop("c", 1, { a: 0, c: 1, b: 2 });
        expect(places()).toEqual({ a: 0, b: 1, c: 2 });

        reorderableTestApi.drop("a", 1, { a: 1, b: 0, c: 2 });
        expect(onReorder.mock.calls).toEqual([["a", 1, ["b", "a", "c"]]]);
      });

      it("isn't saved when the first row is dropped before it is told", () => {
        const { onReorder } = renderList();
        reorderableTestApi.dragStart("a");
        reorderableTestApi.dragStart("c");
        // c is above b, and a has moved below it.
        reorderableTestApi.drop("a", 1, { c: 0, a: 1, b: 2 });
        expect(onReorder.mock.calls).toEqual([["a", 1, ["b", "a", "c"]]]);
        expect(places()).toEqual({ b: 0, a: 1, c: 2 });

        // c's own end comes last and leaves that order alone.
        reorderableTestApi.drop("c", 0, { c: 0, a: 1, b: 2 });
        expect(onReorder).toHaveBeenCalledTimes(1);
        expect(places()).toEqual({ b: 0, a: 1, c: 2 });
      });

      it("isn't left on screen when the first row goes nowhere", () => {
        const { onReorder } = renderList();
        reorderableTestApi.dragStart("a");
        reorderableTestApi.dragStart("c");
        reorderableTestApi.drop("a", 0, { a: 0, c: 1, b: 2 });
        expect(onReorder).not.toHaveBeenCalled();
        expect(places()).toEqual({ a: 0, b: 1, c: 2 });
      });
    });
  });
});
