import { setCurrentLanguage } from "@persistence/i18n";
import { muscleCredit } from "@persistence/training-metrics";

import { coachSubtitle } from "@/ui/containers/YouContainer";
import { historyDayView } from "@/ui/containers/HistoryContainer";
import {
  clockTime,
  dayMonth,
  hoursMinutes,
  liftRows,
  muscleList,
  trainNextLine,
  volumeShort,
  weekday,
} from "../youFormat";

const AT = new Date(2026, 11, 16, 17, 30).toISOString();
const rows = () =>
  muscleCredit([]).filter((r) => r.group === "chest" || r.group === "back");

const lift = {
  exerciseId: "e1",
  name: "Bench Press",
  weightKg: 120,
  reps: 7,
  startedAt: AT,
  oneRepMaxKg: 142.5,
  isRecord: false,
};

const day = () =>
  historyDayView(
    {
      key: "2026-12-16",
      workouts: [],
      muscles: [],
      totals: { workouts: 0, durationSeconds: 0, volumeKg: 0, sets: 0 },
    },
    {
      fuel: null,
      steps: 8240,
      weightKg: 72.4,
      habits: new Set(),
      sleepHours: 7.5,
    },
    { gender: "male", unit: "kg" },
  );

afterEach(() => setCurrentLanguage("en"));

it("keeps the English wording", () => {
  expect(hoursMinutes(4 * 3600 + 5 * 60)).toBe("4h 05m");
  expect(volumeShort(24100, "kg")).toBe("24.1 t");
  expect(clockTime(AT)).toBe("17:30");
  expect(weekday(AT)).toBe("Wed");
  expect(dayMonth("2026-12-16")).toBe("16 Dec");
  expect(coachSubtitle("personal_trainer", "2026-03-10T00:00:00Z")).toBe(
    "Since Mar 2026",
  );
  expect(liftRows([lift], "kg")[0]?.detail).toBe("120 kg × 7 · Wed");
  expect(day().title).toBe("Wed 16 December");
  expect(day().values.at(-1)?.value).toBe("7.5h ✓");
});

it("writes the You page numbers and dates in German", () => {
  setCurrentLanguage("de");
  expect(hoursMinutes(4 * 3600 + 5 * 60)).toBe("4:05 h");
  expect(volumeShort(24100, "kg")).toBe("24,1 t");
  expect(clockTime(AT)).toBe("17:30");
  expect(dayMonth("2026-12-16")).toBe("16. Dez.");
  expect(coachSubtitle("physiotherapist", "2026-03-10T00:00:00Z")).toBe(
    "Physiotherapeut · seit März 2026",
  );
  expect(coachSubtitle("personal_trainer", "2026-03-10T00:00:00Z")).toBe(
    "Seit März 2026",
  );
  expect(liftRows([lift], "kg")[0]).toMatchObject({
    detail: "120 kg × 7 · Mi",
    value: "142,5 kg",
  });
  expect(day().title).toBe("Mi., 16. Dezember");
  expect(day().values.map((v) => [v.label, v.value])).toEqual([
    ["Kalorien", "—"],
    ["Schritte", "8.240"],
    ["Gewicht", "72,4 kg"],
    ["Wasser", "—"],
    ["Schlaf", "7,5 h ✓"],
  ]);
});

it("keeps German muscle names capitalised", () => {
  expect(muscleList(rows())).toMatch(/^(Chest, back|Back, chest)$/);
  setCurrentLanguage("de");
  expect(muscleList(rows())).toMatch(/^(Brust, Rücken|Rücken, Brust)$/);
  expect(trainNextLine(rows())?.hint).toMatch(/^Wochenpensum/);
});
