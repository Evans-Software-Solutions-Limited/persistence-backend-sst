import { act, fireEvent } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { Text } from "react-native";
import { setCurrentLanguage } from "@persistence/i18n";

import * as popUps from "@/ui/components/foundation/popUpQueue";
import { InMemoryApiAdapter } from "@/adapters/api/__tests__/in-memory-api.adapter";
import { fail } from "@/shared/errors";
import type { Adapters } from "@/shared/types";
import { useCoachTranslations } from "@/state/coach-translations";
import {
  type CoachTextScreen,
  SCREENS,
} from "@/ui/components/translation/__tests__/coachTextScreens";
import { CoachText } from "@/ui/components/translation/CoachText";
import { AdapterProvider } from "@/ui/hooks/useAdapters";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { CoachTranslationSheetContainer } from "../CoachTranslationSheetContainer";

jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn() }));
const copy = jest.mocked(Clipboard.setStringAsync);
let alert: jest.SpyInstance;

beforeEach(() => {
  copy.mockReset();
  copy.mockResolvedValue(true);
  alert = jest
    .spyOn(popUps, "showPopUp")
    .mockImplementation(() => ({ dismiss: () => {} }));
  useCoachTranslations.setState({
    originals: new Set(),
    options: null,
    open: false,
  });
});
afterEach(() => {
  alert.mockRestore();
  act(() => setCurrentLanguage("en"));
});

const named = (name: string) => SCREENS.find((s) => s.name === name)!;

function open(screen: CoachTextScreen, on = true) {
  const api = new InMemoryApiAdapter();
  const adapters = {
    api,
    auth: {
      getSession: async () => ({ ok: true, value: null }),
      onAuthStateChange: () => () => {},
    },
    storage: {},
    health: {},
    notifications: {},
    netInfo: {},
  } as unknown as Adapters;
  const v = renderWithTheme(
    <AdapterProvider adapters={adapters}>
      {screen.ui(on)}
      <CoachTranslationSheetContainer />
    </AdapterProvider>,
  );
  /** The menu, as a screen reader opens it. */
  const menu = () =>
    fireEvent(
      v.getByTestId(`coach-translation-action-${screen.ids[0]}`),
      "accessibilityAction",
      { nativeEvent: { actionName: "options" } },
    );
  return { api, v, menu };
}

describe.each(SCREENS)("$name", (screen) => {
  it("shows the translation, and swaps to the writer's words and back", () => {
    const { v } = open(screen);
    expect(v.getAllByText(screen.translated).length).toBeGreaterThan(0);
    expect(v.queryByText(screen.original)).toBeNull();
    expect(v.getByText("Translated from German")).toBeTruthy();
    fireEvent.press(v.getByText("Show original"));
    expect(v.getAllByText(screen.original).length).toBeGreaterThan(0);
    expect(v.queryByText(screen.translated)).toBeNull();
    expect(v.getByText("Original · German")).toBeTruthy();
    fireEvent.press(v.getByText("Show translation"));
    expect(v.getAllByText(screen.translated).length).toBeGreaterThan(0);
  });

  it("reports every translation its line stands for", async () => {
    const { api, v, menu } = open(screen);
    menu();
    await act(async () => {
      fireEvent.press(v.getByText("Report translation"));
    });
    expect(api.translationReports).toEqual([screen.ids]);
    expect(alert).toHaveBeenLastCalledWith(
      "Report sent privately to the Persistence team.",
    );
  });

  it("shows the writer's words when the phone changed to their language", () => {
    act(() => setCurrentLanguage("de"));
    const { v } = open(screen);
    const original = screen.originalInGerman ?? screen.original;
    expect(v.getAllByText(original).length).toBeGreaterThan(0);
    expect(v.queryByTestId(/^coach-translation-/)).toBeNull();
  });

  it("with no translation: the original, and nothing to press or hold", () => {
    const { v } = open(screen, false);
    expect(v.getAllByText(screen.original).length).toBeGreaterThan(0);
    expect(v.queryByTestId(/^coach-translat/)).toBeNull();
  });
});

describe("the options", () => {
  it("open on a long press and copy what is on screen", async () => {
    const { v, menu } = open(named("Form question"));
    fireEvent(v.getByTestId("coach-translated-q-prompt"), "longPress");
    expect(v.getByText("German, as Jordan wrote it")).toBeTruthy();
    await act(async () => {
      fireEvent.press(v.getByText("Copy translation"));
    });
    expect(copy).toHaveBeenLastCalledWith(
      "How did you sleep?\nThink of the whole week.\nWell\nSchlecht",
    );
    menu();
    fireEvent.press(v.getByTestId("chat-translation-swap"));
    menu();
    await act(async () => {
      fireEvent.press(v.getByText("Copy original"));
    });
    expect(copy).toHaveBeenLastCalledWith(
      "Wie war dein Schlaf?\nDenk an die ganze Woche.\nGut\nSchlecht",
    );
  });

  it("open on holding a Plan note, which a tap still opens in full", () => {
    const { v } = open(named("Plan note"));
    fireEvent.press(v.getByTestId("train-note-b1"));
    expect(
      v.getByTestId("train-note-b1").props.accessibilityState,
    ).toMatchObject({ expanded: true });
    fireEvent(v.getByTestId("train-note-b1"), "longPress");
    expect(useCoachTranslations.getState()).toMatchObject({
      open: true,
      options: { shown: "Nice work Monday.", authorName: "Jordan Reid" },
    });
  });

  it("don't name a language the app has no name for", () => {
    const { v, menu } = open({
      ...named("Meal plan note"),
      ids: ["fr"],
      ui: () => (
        <CoachText
          authorName={null}
          shown={{
            texts: ["Eat first."],
            line: { ids: ["fr"], from: null, showsOriginal: false },
          }}
        >
          <Text>Eat first.</Text>
        </CoachText>
      ),
    });
    expect(v.getByText("Translated")).toBeTruthy();
    // Another accessibility action does nothing.
    fireEvent(
      v.getByTestId("coach-translation-action-fr"),
      "accessibilityAction",
      { nativeEvent: { actionName: "activate" } },
    );
    expect(useCoachTranslations.getState().open).toBe(false);
    menu();
    expect(v.queryByText(/German|English/)).toBeNull();
  });

  it("don't name a coach the screen doesn't know", () => {
    const { v, menu } = open(named("Workout"));
    menu();
    expect(v.queryByText(/wrote it/)).toBeNull();
    expect(
      v.getByText("Tell us it reads wrong. They aren’t told."),
    ).toBeTruthy();
  });

  it("say so when a copy or a report fails", async () => {
    const { api, v, menu } = open(named("Form question"));
    copy.mockRejectedValueOnce(new Error("no clipboard"));
    menu();
    await act(async () => {
      fireEvent.press(v.getByText("Copy translation"));
    });
    expect(alert).toHaveBeenLastCalledWith("Something went wrong");
    alert.mockClear();
    api.translationReportResults.push(
      fail({ kind: "api", code: "server", status: 429, message: "no" }),
    );
    menu();
    await act(async () => {
      fireEvent.press(v.getByText("Report translation"));
    });
    expect(alert.mock.calls).toEqual([["Something went wrong"]]);
  });
});

it("a past answer's choice changes with its question", () => {
  const { v } = open(named("Past form answer"));
  expect(v.getByText("Well")).toBeTruthy();
  fireEvent.press(v.getByText("Show original"));
  expect(v.getByText("Gut")).toBeTruthy();
});
