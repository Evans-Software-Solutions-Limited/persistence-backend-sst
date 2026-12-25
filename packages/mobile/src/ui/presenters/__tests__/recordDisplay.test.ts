import type { RecordType } from "@/domain/models/record";
import { clock, recordDisplay } from "../recordDisplay";

it("writes seconds as a clock", () => {
  expect([9, 65, 59.6, 3600, 3725].map(clock)).toEqual([
    "0:09",
    "1:05",
    "1:00",
    "1:00:00",
    "1:02:05",
  ]);
});

it("gives each kind of record its own unit, in the chosen system", () => {
  const show = (type: RecordType, value: number, unit: "kg" | "lb") => {
    const d = recordDisplay({ recordType: type, value }, unit);
    return `${d.value} ${d.unit}`.trim();
  };
  expect(show("max_weight", 61.25, "kg")).toBe("61.25 kg");
  expect(show("max_weight", 100, "lb")).toBe("220.5 lb");
  expect(show("longest_distance", 5000, "kg")).toBe("5.00 km");
  expect(show("longest_distance", 1609.344, "lb")).toBe("1.00 mi");
  expect(show("best_time", 1500, "kg")).toBe("25:00");
  expect(show("max_reps", 12, "lb")).toBe("12 reps");
});
