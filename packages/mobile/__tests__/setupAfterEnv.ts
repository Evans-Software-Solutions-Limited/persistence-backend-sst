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
