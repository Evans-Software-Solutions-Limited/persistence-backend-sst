import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { StyleSheet } from "react-native";
import { act } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { TogetherBtn } from "../../../presenters/TogetherBtn";
import { Btn } from "../Btn";

/** PER-246: a long German word must stay whole; English must not change. */

beforeAll(() => loadLanguage("de"));
afterEach(() => act(() => setCurrentLanguage("en")));

const box = (view: ReturnType<typeof renderWithTheme>, label: string) => {
  const text = view.getByText(label);
  let node = text.parent;
  const isBox = () => {
    const style = StyleSheet.flatten(node?.props.style);
    return style?.height === 52 || style?.minHeight === 52;
  };
  while (node && !isBox()) node = node.parent;
  return { text: text.props, style: StyleSheet.flatten(node!.props.style) };
};

const BUTTONS = [
  [
    "Btn",
    (label: string) => (
      <Btn full size="lg" onPress={jest.fn()}>
        {label}
      </Btn>
    ),
  ],
  [
    "TogetherBtn",
    (label: string) => <TogetherBtn onPress={jest.fn()}>{label}</TogetherBtn>,
  ],
] as const;

describe.each(BUTTONS)("%s", (_, button) => {
  it("keeps its size and spacing in English", () => {
    const { text, style } = box(renderWithTheme(button("Cancel")), "Cancel");
    expect(text.numberOfLines).toBeUndefined();
    expect(text.adjustsFontSizeToFit).toBeUndefined();
    expect(style).toMatchObject({ height: 52, paddingLeft: 20 });
  });

  it("gives a long German word the side space, then a smaller size", () => {
    setCurrentLanguage("de");
    const { text, style } = box(
      renderWithTheme(button("Abbrechen")),
      "Abbrechen",
    );
    expect(text).toMatchObject({
      numberOfLines: 1,
      adjustsFontSizeToFit: true,
    });
    expect(style).toMatchObject({ minHeight: 52, paddingLeft: 6 });
  });

  it("grows when several German words need two lines", () => {
    setCurrentLanguage("de");
    const label = "Annehmen und speichern";
    const { text, style } = box(renderWithTheme(button(label)), label);
    expect(text.numberOfLines).toBeUndefined();
    expect(style.height).toBe("auto");
    expect(style).toMatchObject({ minHeight: 52, paddingLeft: 20 });
  });
});
