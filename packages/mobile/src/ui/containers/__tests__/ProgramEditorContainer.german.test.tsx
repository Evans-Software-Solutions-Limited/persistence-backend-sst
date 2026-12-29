import { setCurrentLanguage } from "@persistence/i18n";
import { act, fireEvent } from "@testing-library/react-native";
import { Alert } from "react-native";
import { useUserMode } from "@/state/user-mode";
import { ProgramEditorContainer } from "@/ui/containers/ProgramEditorContainer";
import { setupCoachForms } from "./coachFormsTestKit";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  useNavigation: () => ({ isFocused: () => true, addListener: () => () => {} }),
  useFocusEffect: () => {},
  useIsFocused: () => true,
}));

describe("ProgramEditorContainer in German", () => {
  beforeEach(() =>
    useUserMode.setState({ mode: "coach", isTrainerEligible: true }),
  );
  afterEach(() => {
    act(() => setCurrentLanguage("en"));
    jest.restoreAllMocks();
  });

  it("a save error on screen follows the language, for each reason", async () => {
    const h = setupCoachForms();
    const view = h.render(<ProgramEditorContainer />);
    fireEvent.changeText(
      view.getByPlaceholderText("e.g. Strength Foundations"),
      "Kraft",
    );
    for (const [code, english, german] of [
      ["invalid_workouts", /^Every workout must/, /^Jedes Workout muss/],
      ["not_found", /^This programme no longer/, /^Dieses Programm gibt es/],
      ["already_assigned", /^Couldn't save the/, /konnte nicht gespeichert/],
    ] as const) {
      h.api.nextProgramError = { code, message: "x" };
      await act(async () => {
        fireEvent.press(
          view.getByText(/^(Create programme|Programm erstellen)$/),
        );
      });
      expect(view.getByText(english)).toBeTruthy();
      act(() => setCurrentLanguage("de"));
      expect(view.getByText(german)).toBeTruthy();
      act(() => setCurrentLanguage("en"));
    }
  });

  it("explains why a programme can't be deleted", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const h = setupCoachForms();
    const created = await h.api.createProgram({
      name: "Kraft",
      description: null,
      durationWeeks: 8,
      daysPerWeek: 3,
      workoutIds: [],
    });
    if (!created.ok) throw new Error("setup");
    setCurrentLanguage("de");
    const view = h.render(
      <ProgramEditorContainer programId={created.value.id} />,
    );
    const remove = await view.findByText("Programm löschen");
    for (const [code, title, body] of [
      [
        "PROGRAM_HAS_LIVE_ASSIGNMENTS",
        "Löschen noch nicht möglich",
        /^Hebe zuerst die Zuweisung/,
      ],
      ["not_found", "Fehler", /konnte nicht gelöscht werden/],
    ] as const) {
      h.api.nextProgramError = { code, message: "x" };
      await act(async () => {
        fireEvent.press(remove);
      });
      expect(alert).toHaveBeenLastCalledWith(
        title,
        expect.stringMatching(body),
        expect.any(Array),
        expect.any(Object),
      );
    }
  });
});
