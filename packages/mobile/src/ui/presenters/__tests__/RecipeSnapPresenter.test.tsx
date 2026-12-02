import { fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  RecipeSnapPresenter,
  type RecipeSnapPresenterProps,
} from "../RecipeSnapPresenter";

function render(over: Partial<RecipeSnapPresenterProps> = {}) {
  const props: RecipeSnapPresenterProps = {
    stage: "permission",
    offline: false,
    onRequestPermission: jest.fn(),
    onPickFromLibrary: jest.fn(),
    errorMessage: null,
    onRetry: jest.fn(),
    onChooseAnother: jest.fn(),
    onBack: jest.fn(),
    ...over,
  };
  return { ...renderWithTheme(<RecipeSnapPresenter {...props} />), props };
}

describe("RecipeSnapPresenter — permission stage (camera refused)", () => {
  it("shows the offline notice instead of the camera buttons when offline", () => {
    const { getByTestId, queryByTestId } = render({ offline: true });
    expect(getByTestId("recipe-snap-offline")).toBeTruthy();
    expect(queryByTestId("recipe-snap-permission")).toBeNull();
  });

  it("prompts for camera access", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("recipe-snap-grant"));
    expect(props.onRequestPermission).toHaveBeenCalledTimes(1);
  });

  it("offers a library pick without camera access", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("recipe-snap-pick-library-no-permission"));
    expect(props.onPickFromLibrary).toHaveBeenCalledTimes(1);
  });
});

describe("RecipeSnapPresenter — no capture screen (PER-165)", () => {
  it.each(["permission", "extracting", "error"] as const)(
    "never renders the camera, shutter, library button or hint (%s)",
    (stage) => {
      const { queryByTestId } = render({ stage });
      expect(queryByTestId("recipe-snap-camera")).toBeNull();
      expect(queryByTestId("recipe-snap-shutter")).toBeNull();
      expect(queryByTestId("recipe-snap-pick-library")).toBeNull();
      expect(queryByTestId("recipe-snap-hint")).toBeNull();
    },
  );
});

describe("RecipeSnapPresenter — extracting stage", () => {
  it("shows an extracting indicator", () => {
    const { getByTestId } = render({ stage: "extracting" });
    expect(getByTestId("recipe-snap-extracting")).toBeTruthy();
  });
});

describe("RecipeSnapPresenter — error stage", () => {
  it("shows the error message and Retry / Choose another actions", () => {
    const { getByTestId, getByText, props } = render({
      stage: "error",
      errorMessage: "Daily AI limit reached.",
    });
    expect(getByText("Daily AI limit reached.")).toBeTruthy();
    fireEvent.press(getByTestId("recipe-snap-retry"));
    expect(props.onRetry).toHaveBeenCalledTimes(1);
    fireEvent.press(getByTestId("recipe-snap-choose-another"));
    expect(props.onChooseAnother).toHaveBeenCalledTimes(1);
  });

  it("falls back to generic copy when no errorMessage is set", () => {
    const { getByText } = render({ stage: "error", errorMessage: null });
    expect(getByText("Couldn't read this photo — try again.")).toBeTruthy();
  });
});

describe("RecipeSnapPresenter — header", () => {
  it("Back fires onBack", () => {
    const { getByTestId, props } = render();
    fireEvent.press(getByTestId("recipe-snap-back"));
    expect(props.onBack).toHaveBeenCalledTimes(1);
  });
});
