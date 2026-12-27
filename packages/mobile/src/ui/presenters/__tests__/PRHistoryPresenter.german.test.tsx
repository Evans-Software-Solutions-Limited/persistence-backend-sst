import { setCurrentLanguage } from "@persistence/i18n";
import { act } from "@testing-library/react-native";
import type { PersonalRecord } from "@/domain/models/record";
import { renderWithTheme } from "../../../../__tests__/test-utils";
import { PRHistoryPresenter } from "../PRHistoryPresenter";

afterEach(() => setCurrentLanguage("en"));

const record = (
  id: string,
  recordType: PersonalRecord["recordType"],
  value: number,
) =>
  ({
    id,
    recordType,
    value,
    exerciseName: id,
    achievedAt: new Date().toISOString(),
  }) as PersonalRecord;

it("writes values and units in the language on screen", async () => {
  const view = renderWithTheme(
    <PRHistoryPresenter
      prs={[
        record("Bench", "1rm", 92.5),
        record("Pull-up", "max_reps", 12),
        record("Run", "longest_distance", 5250),
      ]}
    />,
  );
  for (const text of ["92.5", "reps", "5.25"]) view.getByText(text);
  await act(async () => setCurrentLanguage("de"));
  for (const text of ["92,5", "Wdh.", "5,25"]) view.getByText(text);
});

it("writes weight and distance in the units of someone who uses pounds", () => {
  const view = renderWithTheme(
    <PRHistoryPresenter
      weightUnit="lb"
      prs={[
        record("Bench", "1rm", 100),
        record("Run", "longest_distance", 1609.344),
      ]}
    />,
  );
  for (const text of ["220.5", "lb", "1.00", "mi"]) view.getByText(text);
});
