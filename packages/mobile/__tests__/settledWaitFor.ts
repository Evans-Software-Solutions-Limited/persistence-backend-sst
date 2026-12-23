/**
 * `waitFor` and `findBy*` finish the work already under way before they return.
 *
 * What a test waits for often starts more work: a card appears, and a child
 * that mounted with it loads its own data. `waitFor` only looks every 50 ms,
 * which usually leaves that load time to finish. On a busy runner the look can
 * come straight after the card appears, so the load lands once `waitFor` has
 * returned, outside `act`, and the test fails at random (PER-255).
 *
 * This mocks Testing Library's own module because `findBy*` uses it too. A
 * wait that fails still fails, and an update that lands later than `settle`
 * covers still warns.
 */
jest.mock("@testing-library/react-native/build/wait-for", () => {
  const { default: waitFor } = jest.requireActual<{
    default: (...args: unknown[]) => Promise<unknown>;
  }>("@testing-library/react-native/build/wait-for");
  return {
    __esModule: true,
    default: async (...args: unknown[]) => {
      const result = await waitFor(...args);
      // Loaded here because `settle` imports Testing Library, which imports this.
      const { settle } =
        jest.requireActual<typeof import("./settle")>("./settle");
      await settle();
      return result;
    },
  };
});

export {};
