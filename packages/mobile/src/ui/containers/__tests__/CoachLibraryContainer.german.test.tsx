import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import { CoachFormsLibraryContainer } from "@/ui/containers/CoachLibraryContainer";
import {
  COACH,
  makeForm,
  makeSchedule,
  q,
  setupCoachForms,
} from "./coachFormsTestKit";
import { settle } from "../../../../__tests__/settle";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useRouter: () => ({ push: jest.fn(), back: jest.fn(), replace: jest.fn() }),
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => {},
}));

describe("CoachFormsLibraryContainer in German", () => {
  afterEach(() => act(() => setCurrentLanguage("en")));

  it("changes headings and rows already on screen", async () => {
    const h = setupCoachForms({ online: false });
    h.storage.cacheCoachForms(COACH, {
      forms: [
        makeForm("f-week", "Wochencheck"),
        makeForm("f-draft", "Entwurf", [q("a"), q("b")]),
      ],
      templates: [],
      asOf: "a",
    });
    h.storage.cacheCoachFormSchedules(COACH, [
      makeSchedule("s1", "f-week", "weekly"),
    ]);
    const view = h.render(<CoachFormsLibraryContainer />);
    expect(view.getByText("Not sent yet")).toBeTruthy();
    expect(view.getByText("Sun 09:00 · all clients")).toBeTruthy();

    act(() => setCurrentLanguage("de"));

    expect(view.getByText("Noch nicht gesendet")).toBeTruthy();
    expect(view.getByText("So 09:00 · alle Kunden")).toBeTruthy();
    expect(view.getByText("2 Fragen")).toBeTruthy();
    expect(view.queryByText("Not sent yet")).toBeNull();
    await settle();
  });
});
