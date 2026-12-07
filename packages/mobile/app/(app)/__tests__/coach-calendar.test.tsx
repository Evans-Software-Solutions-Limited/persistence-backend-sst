import { render } from "@testing-library/react-native";
import CoachCalendarScreen from "../coach-calendar";

const mockRedirect = jest.fn((_props: { href: unknown }) => null);
jest.mock("expo-router", () => ({
  Redirect: (props: { href: unknown }) => mockRedirect(props),
}));

describe("/coach-calendar (kept for old links)", () => {
  it("opens Today's Calendar tab (PER-195, canvas C4b)", () => {
    render(<CoachCalendarScreen />);
    expect(mockRedirect).toHaveBeenLastCalledWith({
      href: { pathname: "/(app)/(tabs)", params: { view: "calendar" } },
    });
  });
});
