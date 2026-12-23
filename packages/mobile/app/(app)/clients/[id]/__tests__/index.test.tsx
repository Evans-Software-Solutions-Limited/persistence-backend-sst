import { act, render } from "@testing-library/react-native";
import { Text } from "react-native";
import { useUserMode } from "@/state/user-mode";

const mockParams: { id?: string } = { id: "client-9" };

jest.mock("expo-router", () => ({
  Redirect: ({ href }: { href: string }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text: T } = require("react-native");
    return <T testID="redirect">{href}</T>;
  },
  useLocalSearchParams: () => mockParams,
}));

jest.mock("@/ui/containers/ClientDetailContainer", () => ({
  ClientDetailContainer: ({ bottomBar }: { bottomBar?: unknown }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text: T, View: V } = require("react-native");
    return (
      <V>
        <T testID="client-detail-container">detail</T>
        {bottomBar}
      </V>
    );
  },
}));

// PER-185: the coach tab bar the screen hands the container.
jest.mock("@/ui/containers/CoachStackTabBar", () => ({
  CoachStackTabBar: () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text: T } = require("react-native");
    return <T testID="coach-stack-tab-bar">bar</T>;
  },
}));

void Text;

// eslint-disable-next-line import/first
import ClientDetailScreen from "../index";

describe("ClientDetailScreen coach-mode gate", () => {
  afterEach(() => {
    // The screen is still mounted here.
    act(() => useUserMode.setState({ mode: "athlete" }));
    mockParams.id = "client-9";
  });

  it("renders the container in coach mode", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const { getByTestId, queryByTestId } = render(<ClientDetailScreen />);
    expect(getByTestId("client-detail-container")).toBeTruthy();
    expect(queryByTestId("redirect")).toBeNull();
  });

  it("PER-185: keeps the coach tab bar on the client screen (C3b)", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    const { getByTestId } = render(<ClientDetailScreen />);
    expect(getByTestId("coach-stack-tab-bar")).toBeTruthy();
  });

  it("PER-185: no tab bar when an athlete is bounced home", () => {
    useUserMode.setState({ mode: "athlete" });
    const { queryByTestId } = render(<ClientDetailScreen />);
    expect(queryByTestId("coach-stack-tab-bar")).toBeNull();
  });

  it("redirects home in athlete mode", () => {
    useUserMode.setState({ mode: "athlete" });
    const { getByTestId, queryByTestId } = render(<ClientDetailScreen />);
    expect(getByTestId("redirect").props.children).toBe("/(app)/(tabs)");
    expect(queryByTestId("client-detail-container")).toBeNull();
  });

  it("redirects home when the id is missing", () => {
    useUserMode.setState({ mode: "coach", isTrainerEligible: true });
    mockParams.id = undefined;
    const { getByTestId } = render(<ClientDetailScreen />);
    expect(getByTestId("redirect").props.children).toBe("/(app)/(tabs)");
  });
});
