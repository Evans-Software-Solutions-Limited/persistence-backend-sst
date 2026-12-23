import { setImmediate, setTimeout } from "node:timers";

/**
 * Hold each test open for a moment before Testing Library unmounts it, so an
 * update that arrives just after the last assertion always warns. Without
 * this it warns only when it happens to beat the unmount, and the test is
 * flaky instead of failing. Import this before Testing Library: `afterEach`
 * hooks run in the order they are added, and its import adds the unmount.
 */
afterEach(async () => {
  await new Promise<void>((resolve) =>
    setImmediate(() => setTimeout(resolve, 5)),
  );
});
