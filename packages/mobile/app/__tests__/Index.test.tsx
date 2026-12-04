import { renderWithTheme } from "../../__tests__/test-utils";
import { StyleSheet } from "react-native";
import { ScreenBackground } from "../../src/ui/components/ScreenBackground";
import Index from "../index";

jest.mock("../../src/ui/components", () => ({
  PLogoDrawLoader: () => null,
}));

describe("Index bootstrap", () => {
  it("is transparent over the shared screen glow (PER-167)", () => {
    const view = renderWithTheme(
      <ScreenBackground>
        <Index />
      </ScreenBackground>,
    );

    expect(
      StyleSheet.flatten(
        view.getByTestId("root-bootstrap-loading").props.style,
      ),
    ).not.toHaveProperty("backgroundColor");
    expect(
      view.getAllByTestId("screen-glow", { includeHiddenElements: true }),
    ).toHaveLength(1);
  });
});
