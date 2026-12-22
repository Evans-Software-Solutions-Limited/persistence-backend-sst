import {
  clock,
  dayAndTime,
  duration,
  isSoon,
  personNames,
  shortDate,
  timeLeft,
  workoutWhen,
} from "../onePhoneCopy";
import { at, NOW } from "./onePhoneFixtures";

it("counts down as the canvas does", () => {
  const left = (hours: number) =>
    timeLeft(new Date(NOW + hours * 3_600_000).toISOString(), NOW);
  expect(left(28)).toBe("1 d 4 h left");
  expect(left(48)).toBe("2 d left");
  expect(left(20.5)).toBe("20 h left");
  expect(left(3)).toBe("3 h left");
  expect(left(0.5)).toBe("30 min left");
  expect(left(0)).toBe("1 min left");
  expect(isSoon(at(18, 20, 59), NOW)).toBe(true);
  expect(isSoon(at(18, 21), NOW)).toBe(false);
});

it("writes dates and times as the canvas does", () => {
  expect(workoutWhen(at(17, 18, 5), at(17, 18, 57))).toBe(
    "Thu 17 Dec · 18:05–18:57",
  );
  expect(dayAndTime(at(17, 18, 5))).toBe("Thu 18:05");
  expect(shortDate(at(9, 12))).toBe("9 Dec");
  expect(clock(at(9, 7, 3))).toBe("07:03");
  expect(duration(at(17, 18, 5), at(17, 18, 57, 8))).toBe("52:08");
  expect(duration(at(17, 18), at(17, 19, 2, 8))).toBe("1:02:08");
  expect(duration(at(17, 19), at(17, 18))).toBe("0:00");
});

it("names people without a pronoun or a blank", () => {
  expect(personNames("  Bradley Evans ")).toMatchObject({
    full: "Bradley Evans",
    first: "Bradley",
    initials: "BE",
  });
  expect(personNames(null).first).toBe("Training partner");
});
