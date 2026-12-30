import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { PopUpHost } from "../PopUpHost";
import { currentPopUp, resetPopUpsForTests, showPopUp } from "../popUpQueue";

const onLink = jest.fn();
const onYes = jest.fn();

function show() {
  render(<PopUpHost />);
  act(() => {
    showPopUp("Title", "Body", [{ text: "Yes", onPress: onYes }], {
      dismissible: false,
      footer: { text: "Change this in", link: "Settings", onPress: onLink },
    });
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  resetPopUpsForTests();
});

describe("a pop-up's footer link (PER-266)", () => {
  it("closes the pop-up with no answer, then follows the link once", async () => {
    show();
    const link = await screen.findByTestId("pop-up-link");
    expect(link.props.accessibilityRole).toBe("link");
    expect(screen.getByText("Settings")).toBeTruthy();

    fireEvent.press(link);
    fireEvent.press(link);

    expect(onLink).toHaveBeenCalledTimes(1);
    expect(onYes).not.toHaveBeenCalled();
    expect(currentPopUp()).toBeNull();
  });

  it("draws no line when there is no footer", async () => {
    render(<PopUpHost />);
    act(() => {
      showPopUp("Title");
    });
    await screen.findByText("Title");
    expect(screen.queryByTestId("pop-up-link")).toBeNull();
  });
});
