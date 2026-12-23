import { setCurrentLanguage } from "@persistence/i18n";
import { act, renderHook } from "@testing-library/react-native";
import { useHomeCoach } from "../useHomeCoach";

const mockCoaches = [
  { trainerId: "jordan", name: "Jordan Reed", capabilities: {} },
];
const mockRequests = [
  {
    id: "a",
    formId: "f",
    title: "Weekly check-in",
    description: null,
    coach: { id: "jordan", name: "Jordan Reed" },
    trigger: "weekly",
    periodKey: "p",
    sentAt: new Date().toISOString(),
    dueAt: null,
    closesAt: null,
    status: "pending",
    late: false,
    version: { id: "v", version: 1, questions: [] },
  },
];
const mockForms = { requests: mockRequests, locals: [], refresh: jest.fn() };
const mockSessions = { data: null, reload: jest.fn(), refresh: jest.fn() };
const mockPlans = { plans: [], refresh: jest.fn() };
jest.mock("@/ui/hooks/useMyCoaches", () => ({
  useMyCoaches: () => ({ coaches: mockCoaches }),
}));
jest.mock("@/ui/hooks/useAthleteForms", () => ({
  useAthleteForms: () => mockForms,
}));
jest.mock("@/ui/hooks/useCoachCalendar", () => ({
  useMyCoachSessions: () => mockSessions,
  useAnswerCoachSession: () => jest.fn(),
}));
jest.mock("@/ui/hooks/useCoachPlans", () => ({
  useCoachPlans: () => mockPlans,
}));

afterEach(() => {
  setCurrentLanguage("en");
  jest.restoreAllMocks();
});

it("the forms' due text follows a language change within the same minute", () => {
  const now = Date.now();
  jest.spyOn(Date, "now").mockReturnValue(now);
  const { result } = renderHook(() =>
    useHomeCoach({ userId: "u", enabled: true, home: null }),
  );
  expect(JSON.stringify(result.current.sections)).toContain("No due date");
  act(() => setCurrentLanguage("de"));
  expect(JSON.stringify(result.current.sections)).toContain(
    "Kein Fälligkeitsdatum",
  );
});
