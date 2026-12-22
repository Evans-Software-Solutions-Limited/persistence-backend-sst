import { ScrollView, StyleSheet } from "react-native";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import {
  FormFillPresenter,
  type FormFillPresenterProps,
} from "../FormFillPresenter";

const noop = () => {};

function props(over: Partial<FormFillPresenterProps> = {}) {
  return {
    state: "form",
    formTitle: "Weekly check-in",
    questions: [
      {
        question: {
          id: "energy",
          type: "scale",
          prompt: "Energy this week",
          required: true,
        },
        value: null,
        error: null,
        prefillNote: null,
      },
      {
        question: {
          id: "sessions",
          type: "number",
          prompt: "Sessions done",
          required: true,
          prefill: "sessions_done",
        },
        value: "4",
        error: null,
        prefillNote: "Filled for you · from Train",
      },
      {
        question: {
          id: "weight",
          type: "number",
          prompt: "Weight",
          required: false,
          unit: "kg",
          help: "Morning, before breakfast.",
        },
        value: "82.4",
        error: null,
        prefillNote: null,
      },
    ],
    answered: 2,
    saved: true,
    busy: false,
    banner: null,
    filled: [
      { index: 1, prompt: "Sessions done", detail: "4 sessions · from Train" },
      { index: 2, prompt: "Weight", detail: "82.4 kg · from Body" },
    ],
    scrollTo: null,
    onChange: noop,
    onAddPhoto: noop,
    onSend: noop,
    onClose: noop,
    ...over,
  } as FormFillPresenterProps;
}

const style = (node: { props: { style?: unknown } }) =>
  StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

const layout = (node: Parameters<typeof fireEvent>[0], y: number) =>
  act(() => {
    fireEvent(node, "layout", {
      nativeEvent: { layout: { x: 0, y, width: 350, height: 120 } },
    });
  });

describe("FormFillPresenter · one page (Brad, Dec 2026)", () => {
  it("shows every question, in order, each with its own answer, and N of M answered", () => {
    const { getByText, getByTestId, getAllByRole } = renderWithTheme(
      <FormFillPresenter {...props()} />,
    );
    expect(getByTestId("form-fill-eyebrow").props.children).toBe(
      "Weekly check-in · 2 of 3 answered",
    );
    expect(
      getAllByRole("header").map((h) => h.props.children as string),
    ).toEqual(["Form", "Energy this week", "Sessions done", "Weight"]);
    expect(getByText("Morning, before breakfast.")).toBeTruthy();
    expect(getByTestId("form-fill-answer-0-scale")).toBeTruthy();
    expect(getByTestId("form-fill-answer-1-number").props.value).toBe("4");
    expect(getByTestId("form-fill-answer-2-number").props.value).toBe("82.4");
    expect(getByTestId("form-fill-prefill-note-1").props.children).toBe(
      "Filled for you · from Train",
    );
    // The bar shows the answered share.
    expect(style(getByTestId("form-fill-progress")).width).toBe("67%");
    // No step navigation any more: one Send.
    expect(getByTestId("form-fill-send")).toBeTruthy();
    expect(getByText("Send")).toBeTruthy();
  });

  it("changes go out with their question's index", () => {
    const onChange = jest.fn();
    const onAddPhoto = jest.fn();
    const { getByTestId } = renderWithTheme(
      <FormFillPresenter
        {...props({
          onChange,
          onAddPhoto,
          questions: [
            ...props().questions,
            {
              question: {
                id: "front",
                type: "photo",
                prompt: "Front photo",
                required: false,
              },
              value: { uri: null, mediaId: null },
              error: null,
              prefillNote: null,
            },
          ],
        })}
      />,
    );
    fireEvent.press(getByTestId("form-fill-answer-0-scale-3"));
    expect(onChange).toHaveBeenCalledWith(0, 3);
    fireEvent.changeText(getByTestId("form-fill-answer-2-number"), "83");
    expect(onChange).toHaveBeenCalledWith(2, "83");
    fireEvent.press(getByTestId("form-fill-answer-3-photo-add"));
    expect(onAddPhoto).toHaveBeenCalledWith(3, undefined);
  });

  it("shows each question's error under it, and the banner above Send", () => {
    const base = props();
    const { getByTestId, queryByTestId, getByText } = renderWithTheme(
      <FormFillPresenter
        {...props({
          banner: "Some answers need changing.",
          questions: base.questions.map((q, i) =>
            i === 0 ? { ...q, error: "This question needs an answer." } : q,
          ),
        })}
      />,
    );
    expect(getByTestId("form-fill-error-0").props.children).toBe(
      "This question needs an answer.",
    );
    expect(queryByTestId("form-fill-error-1")).toBeNull();
    expect(getByText("Some answers need changing.")).toBeTruthy();
  });

  it("Send says Sending… and is disabled while busy", () => {
    const onSend = jest.fn();
    const { getByTestId, getByText } = renderWithTheme(
      <FormFillPresenter {...props({ busy: true, onSend })} />,
    );
    expect(getByText("Sending…")).toBeTruthy();
    expect(
      getByTestId("form-fill-send").props.accessibilityState,
    ).toMatchObject({ disabled: true, busy: true });
  });

  it("scrolls to the question asked for, waiting for its layout if needed", () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const view = renderWithTheme(
        <FormFillPresenter {...props({ scrollTo: { index: 2 } })} />,
      );
      // Not laid out yet: nothing to scroll to.
      expect(scrollTo).not.toHaveBeenCalled();
      layout(view.getByTestId("form-fill-q1"), 300);
      expect(scrollTo).not.toHaveBeenCalled();
      layout(view.getByTestId("form-fill-q2"), 520);
      expect(scrollTo).toHaveBeenCalledWith({ y: 504, animated: true });

      // Asked again for one already laid out: straight away.
      scrollTo.mockClear();
      view.rerender(
        <FormFillPresenter {...props({ scrollTo: { index: 1 } })} />,
      );
      expect(scrollTo).toHaveBeenCalledWith({ y: 284, animated: true });
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("closed, waiting and missing states show their message, with no Send", () => {
    for (const [state, id] of [
      ["closed", "form-fill-closed"],
      ["waiting", "form-fill-waiting"],
      ["missing", "form-fill-missing"],
    ] as const) {
      const { getByTestId, queryByTestId, unmount } = renderWithTheme(
        <FormFillPresenter {...props({ state })} />,
      );
      expect(getByTestId(id)).toBeTruthy();
      expect(queryByTestId("form-fill-send")).toBeNull();
      expect(queryByTestId("form-fill-saved")).toBeNull();
      unmount();
    }
  });
});

describe("FormFillPresenter · Filled for you (C4f, PER-181)", () => {
  it("is an eyebrow and hairline rows, with no tinted card", () => {
    const { getByTestId, getByText } = renderWithTheme(
      <FormFillPresenter {...props()} />,
    );
    const block = style(getByTestId("form-fill-filled"));
    expect(block.backgroundColor).toBeUndefined();
    expect(block.borderRadius).toBeUndefined();
    expect(block.padding).toBeUndefined();
    expect(block.marginTop).toBe(16);

    expect(style(getByText("Filled for you"))).toMatchObject({
      textTransform: "uppercase",
      fontSize: 11,
      letterSpacing: 2.6,
      marginBottom: 8,
    });

    for (const i of [1, 2]) {
      const row = style(getByTestId(`form-fill-filled-row-${i}`));
      expect(row).toMatchObject({
        flexDirection: "row",
        justifyContent: "space-between",
        paddingTop: 8,
        paddingBottom: 8,
        borderBottomWidth: 1,
      });
      expect(row.borderBottomColor).toBeDefined();
    }
  });

  it("shows the prompt in grey on the left and the value in mono 600 cyan on the right", () => {
    const { getByTestId, getAllByText } = renderWithTheme(
      <FormFillPresenter {...props()} />,
    );
    // Prompt: Geist 400, 13px, text3 grey. (The question's own heading
    // shares the text.)
    const label = getAllByText("Sessions done")
      .map(style)
      .find((s) => s.fontSize === 13)!;
    expect(label).toMatchObject({ fontSize: 13, color: "#8A8A98" });
    expect(String(label.fontFamily)).not.toMatch(/mono/i);

    // Value: Geist Mono 600 (the weight is baked into the face), cyan.
    const value = getByTestId("form-fill-filled-value-1");
    expect(value.props.children).toBe("4 sessions · from Train");
    expect(style(value)).toMatchObject({
      fontFamily: "GeistMono_600SemiBold",
      fontSize: 13,
      textAlign: "right",
      color: "#67E8F9",
    });
    expect(getByTestId("form-fill-filled-value-2").props.children).toBe(
      "82.4 kg · from Body",
    );
  });

  it("tapping a row scrolls to that question to change it", () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo");
    try {
      const { getByTestId } = renderWithTheme(
        <FormFillPresenter {...props()} />,
      );
      layout(getByTestId("form-fill-q2"), 640);
      const row = getByTestId("form-fill-filled-2");
      expect(row.props.accessibilityLabel).toBe(
        "Weight, 82.4 kg · from Body. Change it",
      );
      fireEvent.press(row);
      expect(scrollTo).toHaveBeenCalledWith({ y: 624, animated: true });
    } finally {
      scrollTo.mockRestore();
    }
  });

  it("is left out when nothing was filled in", () => {
    const { queryByTestId, queryByText } = renderWithTheme(
      <FormFillPresenter {...props({ filled: [] })} />,
    );
    expect(queryByTestId("form-fill-filled")).toBeNull();
    expect(queryByText("Filled for you")).toBeNull();
  });
});
