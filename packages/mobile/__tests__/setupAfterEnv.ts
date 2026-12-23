import { format } from "node:util";

import "./lateUpdates";
import "./settledWaitFor";

import { configure } from "@testing-library/react-native";

/**
 * RNTL's `waitFor`/`findBy*` default to a 1 s timeout. CI runs all ~870
 * suites in parallel, and a container's first load (adapters, React Query,
 * SQLite mocks) has repeatedly taken longer than that on a loaded runner:
 * ClientWeeklySummaryContainer, usePurchaseOfferings and HomeContainer each
 * failed one run this way in a day (PR #679, #680), always at a first load
 * that passes locally. Raise the package default, as `testTimeout` was for
 * the same reason; per-call timeouts still win. A wait that should fail
 * just takes longer to fail (inside the 20 s test timeout).
 */
configure({ asyncUtilTimeout: 5000 });

/**
 * An unexpected `console.error` fails the test that caused it (PER-255). The
 * common one is React's "not wrapped in act(...)": state changed after the
 * test stopped looking, so its assertions may have run against a half-updated
 * screen. Wrap the call that starts the update in `act`, or wait for what it
 * changes with `waitFor`.
 *
 * A test that expects an error says so, and only for that error:
 * `jest.spyOn(console, "error").mockImplementation(() => undefined)`, then an
 * assertion on the spy.
 */
const unexpectedErrors: string[] = [];
const printError = console.error;
console.error = (...args: unknown[]) => {
  const test = expect.getState().currentTestName ?? "outside a test";
  unexpectedErrors.push(`[${test}] ${format(...args)}`);
  printError(...args);
};

function failOnUnexpectedErrors() {
  const errors = unexpectedErrors.splice(0);
  if (errors.length > 0) {
    throw new Error(
      `${errors.length} unexpected console.error call(s):\n\n${errors.join("\n\n")}`,
    );
  }
}
afterEach(failOnUnexpectedErrors);
// Errors from the last test's own clean-up arrive after its `afterEach`.
afterAll(failOnUnexpectedErrors);
