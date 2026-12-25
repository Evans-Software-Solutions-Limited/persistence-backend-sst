import AsyncStorage from "@react-native-async-storage/async-storage";
import { act, render } from "@testing-library/react-native";
import { useEffect, useReducer } from "react";
import {
  Appearance,
  Modal,
  StatusBar,
  Text,
  useColorScheme,
  View,
} from "react-native";

import { StayDark } from "../../components/StayDark";
import { AppMode } from "../AppMode";
import {
  APPEARANCE_WAIT_MS,
  chooseAppearance,
  isAppearanceOffered,
  useAppearance,
} from "../appearance";
import { usePalette } from "../ColourMode";
import { darkColours, lightColours } from "../colours";
import { ThemeProvider } from "../ThemeProvider";

const mockExtra: { appVariant?: string } = {};
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));
const mockFocus = { isOnTop: true };
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocus.isOnTop }));
jest.mock("../useAppFonts", () => ({ useAppFonts: () => [true, null] }));
jest.mock("@react-native-async-storage/async-storage", () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

/** The phone: its own mode, and what the app last asked it to draw in. */
let phone: "light" | "dark" = "dark";
const readers = new Set<() => void>();
const phoneChanged = () => readers.forEach((redraw) => redraw());
/** As the real one: redraws whoever reads it when the phone changes. */
function usePhone() {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    readers.add(redraw);
    return () => void readers.delete(redraw);
  }, []);
  return phone;
}
const setColorScheme = jest.spyOn(Appearance, "setColorScheme");
const getItem = jest.mocked(AsyncStorage.getItem);
const setItem = jest.mocked(AsyncStorage.setItem);
const dev = __DEV__;

function Page() {
  return <Text style={{ color: usePalette().color.$text }}>Page</Text>;
}
const app = (page = <Page />) => (
  <AppMode>
    <ThemeProvider>{page}</ThemeProvider>
  </AppMode>
);
type View_ = ReturnType<typeof render>;
const shown = (view: View_) => {
  const page = view.queryByText("Page");
  if (!page) return null;
  return page.props.style.color === lightColours.$text ? "light" : "dark";
};
/** The one drawn last is the one the phone shows. */
const statusBar = (view: View_) =>
  view.UNSAFE_getAllByType(StatusBar).at(-1)!.props.barStyle;
const open = async (page?: React.ReactElement) => {
  const view = render(app(page));
  await act(async () => {});
  return view;
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.assign(global, { __DEV__: false });
  mockExtra.appVariant = "staging";
  phone = "dark";
  jest.mocked(useColorScheme).mockImplementation(usePhone);
  getItem.mockResolvedValue(null);
  setItem.mockResolvedValue(undefined);
  setColorScheme.mockImplementation(() => undefined);
  useAppearance.setState({ preference: "dark", isLoaded: false });
});
afterEach(() => {
  Object.assign(global, { __DEV__: dev });
  jest.useRealTimers();
});

describe("who can choose Appearance", () => {
  it.each([
    ["staging", true],
    ["development", true],
    ["production", false],
    [undefined, false],
  ])("a %s build: %s", (variant, offered) => {
    mockExtra.appVariant = variant;
    expect(isAppearanceOffered()).toBe(offered);
  });
});

describe.each(["production", undefined])("a %s build", (variant) => {
  it.each(["light", "system"])(
    "is dark with %s saved, on a phone in light mode",
    async (saved) => {
      mockExtra.appVariant = variant;
      phone = "light";
      getItem.mockResolvedValue(saved);
      const view = await open();
      expect(shown(view)).toBe("dark");
      expect(statusBar(view)).toBe("light-content");
      expect(setColorScheme.mock.calls).toEqual([["dark"]]);
    },
  );

  it("stays dark if something still sets a choice", async () => {
    mockExtra.appVariant = variant;
    phone = "light";
    const view = await open();
    act(() => chooseAppearance("light"));
    expect(shown(view)).toBe("dark");
    expect(setColorScheme.mock.calls).toEqual([["dark"]]);
  });

  it("opens without waiting for the phone's storage", () => {
    mockExtra.appVariant = variant;
    expect(shown(render(app()))).toBe("dark");
    expect(getItem).not.toHaveBeenCalled();
  });
});

describe("opening the app", () => {
  it("is dark for someone who hasn't chosen, whatever the phone is set to", async () => {
    phone = "light";
    const view = await open();
    expect(shown(view)).toBe("dark");
    expect(setColorScheme.mock.calls).toEqual([["dark"]]);
  });

  it("draws nothing until it knows, so the first page is the right colour", async () => {
    let answer!: (saved: string) => void;
    getItem.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const view = await open();
    expect(shown(view)).toBeNull();
    expect(setColorScheme).not.toHaveBeenCalled();
    await act(async () => answer("light"));
    expect(shown(view)).toBe("light");
    expect(statusBar(view)).toBe("dark-content");
    expect(setColorScheme.mock.calls).toEqual([["light"]]);
  });

  it.each([
    ["can't be read", () => getItem.mockRejectedValue(new Error("disk"))],
    ["holds something else", () => getItem.mockResolvedValue("sepia")],
  ])("opens dark when the saved choice %s", async (_, given) => {
    given();
    phone = "light";
    expect(shown(await open())).toBe("dark");
  });

  it("opens dark when storage never answers, and ignores a late answer", async () => {
    jest.useFakeTimers();
    let answer!: (saved: string) => void;
    getItem.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const view = await open();
    await act(async () => jest.advanceTimersByTime(APPEARANCE_WAIT_MS - 1));
    expect(shown(view)).toBeNull();
    await act(async () => jest.advanceTimersByTime(1));
    expect(shown(view)).toBe("dark");
    await act(async () => answer("light"));
    expect(shown(view)).toBe("dark");
  });
});

describe("choosing", () => {
  it("changes the open app at once and saves the choice", async () => {
    const view = await open();
    act(() => chooseAppearance("light"));
    expect(shown(view)).toBe("light");
    expect(statusBar(view)).toBe("dark-content");
    expect(setColorScheme).toHaveBeenLastCalledWith("light");
    expect(setItem).toHaveBeenCalledWith(
      "@persistence/theme-preference",
      "light",
    );
  });

  it("still applies when it can't be saved", async () => {
    setItem.mockRejectedValue(new Error("disk full"));
    const view = await open();
    await act(async () => chooseAppearance("light"));
    expect(shown(view)).toBe("light");
  });

  it("keeps the choice when the app is opened again", async () => {
    const first = await open();
    act(() => chooseAppearance("light"));
    const [, saved] = setItem.mock.calls[0]!;
    first.unmount();
    useAppearance.setState({ preference: "dark", isLoaded: false });
    getItem.mockResolvedValue(saved);
    expect(shown(await open())).toBe("light");
  });

  it("Automatic hands the phone back its own mode and follows it live", async () => {
    getItem.mockResolvedValue("system");
    const view = await open();
    expect(setColorScheme.mock.calls).toEqual([["unspecified"]]);
    expect(shown(view)).toBe("dark");
    phone = "light";
    act(() => phoneChanged());
    expect(shown(view)).toBe("light");
    expect(statusBar(view)).toBe("dark-content");
  });
});

describe("StayDark", () => {
  it("is dark inside a light app, clock included, and gives it back", async () => {
    getItem.mockResolvedValue("light");
    const viewer = (
      <StayDark>
        <Page />
      </StayDark>
    );
    const view = await open(viewer);
    expect(shown(view)).toBe("dark");
    expect(statusBar(view)).toBe("light-content");
    view.rerender(app());
    expect(shown(view)).toBe("light");
    expect(statusBar(view)).toBe("dark-content");
  });

  it("gives the clock back to a page that opens over it", async () => {
    getItem.mockResolvedValue("light");
    const viewer = (
      <StayDark>
        <Page />
      </StayDark>
    );
    const view = await open(viewer);
    expect(statusBar(view)).toBe("light-content");
    mockFocus.isOnTop = false;
    view.rerender(app(<StayDark>{<Page />}</StayDark>));
    expect(statusBar(view)).toBe("dark-content");
    expect(shown(view)).toBe("dark");
    mockFocus.isOnTop = true;
    view.rerender(app(viewer));
    expect(statusBar(view)).toBe("light-content");
  });

  it("reaches into a modal", async () => {
    getItem.mockResolvedValue("light");
    const view = await open(
      <StayDark>
        <Modal visible>
          <View>
            <Page />
          </View>
        </Modal>
      </StayDark>,
    );
    expect(view.getByText("Page").props.style.color).toBe(darkColours.$text);
  });
});
