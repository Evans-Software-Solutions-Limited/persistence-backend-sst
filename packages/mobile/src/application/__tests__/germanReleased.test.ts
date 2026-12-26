import { marketsOffered } from "../foodMarket";
import { languagesOffered } from "../language";

// A production build with the real `release.json`: nothing here mocks it.
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { extra: { appVariant: "production" } } },
}));

it("offers German in a production build", () => {
  expect(languagesOffered()).toEqual(["en", "de"]);
});

it("offers Germany as a food market in a production build", () => {
  expect(marketsOffered()).toContain("de-DE");
});
