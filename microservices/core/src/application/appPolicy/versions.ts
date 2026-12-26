/** The oldest version anyone may run when nothing newer is required. */
export const BUILT_IN_MINIMUM = "1.1.3";

/** The table's format check (`app_minimum_versions_format_check`) matches this. */
const appVersion = /^(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})\.(0|[1-9]\d{0,4})$/;
/** iOS leaves out zeros: "26", "16.4", "18.6.2". */
const osVersion = /^\d{1,3}(\.\d{1,3}){0,2}$/;

export const isAppVersion = (value: unknown): value is string =>
  typeof value === "string" && appVersion.test(value);
export const isOsVersion = (value: unknown): value is string =>
  typeof value === "string" && osVersion.test(value);

/** Whether `a` is the same as `b` or newer. A missing part counts as 0. */
export function atLeast(a: string, b: string): boolean {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const difference = (left[i] ?? 0) - (right[i] ?? 0);
    if (difference !== 0) return difference > 0;
  }
  return true;
}
