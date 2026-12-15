import { render } from "@testing-library/react-native";
import StepsHistoryScreen from "../steps-history";

const mockContainer = jest.fn(() => null);

jest.mock("@/ui/containers/StepsHistoryContainer", () => ({
  StepsHistoryContainer: () => mockContainer(),
}));

describe("StepsHistoryScreen", () => {
  it("mounts the steps history container", () => {
    render(<StepsHistoryScreen />);
    expect(mockContainer).toHaveBeenCalled();
  });
});
