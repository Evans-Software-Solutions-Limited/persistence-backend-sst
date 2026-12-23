import { act } from "@testing-library/react-native";

import { settleDelay } from "./settle";

type AnyFn = (...args: unknown[]) => unknown;

/**
 * Keeps every call to `target[method]` waiting, as on a slow connection, until
 * `release()`. The real call then runs and the method is put back.
 */
export function holdCall<T extends object>(target: T, method: keyof T) {
  const methods = target as Record<keyof T, unknown>;
  const real = methods[method] as AnyFn;
  const waiting: (() => void)[] = [];
  const calls: unknown[][] = [];
  methods[method] = (async (...args: unknown[]) => {
    calls.push(args);
    await new Promise<void>((resolve) => waiting.push(resolve));
    return real.apply(target, args);
  }) as AnyFn;
  return {
    calls,
    release: async () => {
      methods[method] = real;
      await act(async () => waiting.splice(0).forEach((go) => go()));
      await settleDelay(20);
    },
  };
}
