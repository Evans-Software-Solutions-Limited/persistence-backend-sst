/**
 * Import this FIRST in a suite whose fixtures and expected text describe a
 * scene in 2026 ("Coaching you since August", "Last done Sun 25 Oct").
 *
 * The app adds the year to a date once it isn't this year, so those suites
 * were due to fail on 1 January 2027 with nothing wrong in the app. This
 * starts the suite's clock at midday on Monday 28 December 2026 and lets it
 * run on from there, so timers, waits and `Date.now()`-relative fixtures all
 * behave as before. It also takes the day of the week out of the result.
 *
 * It only replaces `Date` for the importing test file: each file gets its own
 * globals.
 *
 * `jest.useFakeTimers()` puts the real date back until `useRealTimers()`. In a
 * suite that uses both, pass the date too:
 * `jest.useFakeTimers({ now: Date.now() })`.
 */
const RealDate = Date;
const offset = RealDate.parse("2026-12-28T12:00:00Z") - RealDate.now();

class DateIn2026 extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0) super(RealDate.now() + offset);
    else super(...(args as [number]));
  }

  static override now(): number {
    return RealDate.now() + offset;
  }
}

globalThis.Date = DateIn2026 as DateConstructor;

export {};
