import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";

import { renderWithTheme } from "../../../../../__tests__/test-utils";
import { SCREENS } from "./coachTextScreens";

/**
 * With translation off, each screen is exactly as it was before translation
 * existed: these snapshots were recorded from the code before PER-246 touched
 * it. After a deliberate change to one of these screens, record them again.
 * Styles are flattened, as `[a, b]` and one object with both draw the same.
 */
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));

type Json =
  | string
  | { props: Record<string, unknown>; children: Json[] | null };
function part(root: Json | Json[] | null, id: string): Json | null {
  if (!root || typeof root === "string") return null;
  if (Array.isArray(root)) {
    for (const r of root) {
      const found = part(r, id);
      if (found) return found;
    }
    return null;
  }
  return root.props.testID === id ? root : part(root.children, id);
}

/** Makes each `style` in the tree the one object that is drawn. */
function flattenStyles(node: Json): void {
  if (typeof node === "string") return;
  if (Array.isArray(node.props.style))
    node.props = {
      ...node.props,
      style: StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>),
    };
  node.children?.forEach(flattenStyles);
}

afterEach(() => act(() => setCurrentLanguage("en")));

it.each(SCREENS)("$name: off, it is exactly as before", (screen) => {
  const view = renderWithTheme(screen.ui(false));
  const shown = part(view.toJSON() as Json | Json[], screen.part);
  expect(shown).not.toBeNull();
  flattenStyles(shown!);
  expect(shown).toMatchSnapshot();
});
