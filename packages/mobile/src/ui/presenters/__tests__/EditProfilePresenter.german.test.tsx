import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import {
  EditProfilePresenter,
  type EditProfilePresenterProps,
} from "../EditProfilePresenter";

const props = (
  over: Partial<EditProfilePresenterProps>,
): EditProfilePresenterProps => ({
  fullName: "Brad",
  fitnessLevel: "intermediate",
  dateOfBirth: "1990-01-15",
  gender: null,
  heightCm: "179,1",
  weightUnit: "kg",
  heightUnit: "ftin",
  isProfilePublic: false,
  isSaving: false,
  isLoadingInitial: false,
  errorMessage: null,
  onFullNameChange: jest.fn(),
  onFitnessLevelChange: jest.fn(),
  onGenderChange: jest.fn(),
  onDateOfBirthChange: jest.fn(),
  onHeightCmChange: jest.fn(),
  onWeightUnitChange: jest.fn(),
  onHeightUnitChange: jest.fn(),
  onIsProfilePublicChange: jest.fn(),
  onSave: jest.fn(),
  onBack: jest.fn(),
  ...over,
});

describe("EditProfilePresenter in German", () => {
  beforeEach(() => setCurrentLanguage("de"));
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("fills in and reads back inches with a decimal comma", () => {
    const onHeightCmChange = jest.fn();
    const view = renderWithTheme(
      <EditProfilePresenter {...props({ onHeightCmChange })} />,
    );
    const inches = view.getByTestId("edit-profile-height-inches");
    expect(inches.props.value).toBe("10,5");
    fireEvent.changeText(inches, "11,5");
    expect(onHeightCmChange).toHaveBeenLastCalledWith("181.6");
  });

  it("rewrites the inches when the language changes with the page open", () => {
    const view = renderWithTheme(<EditProfilePresenter {...props({})} />);
    act(() => setCurrentLanguage("en"));
    expect(view.getByTestId("edit-profile-height-inches").props.value).toBe(
      "10.5",
    );
  });
});
