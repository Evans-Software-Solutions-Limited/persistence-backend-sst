import type {
  HealthPermissionStatus,
  HealthPort,
} from "@/domain/ports/health.port";
import { canAskForHealth, offersLanguageStep } from "../onboardingOffers";

// The off state: production while `release.json` has German switched off.
jest.mock("../../../../i18n/src/release.json", () => ({
  germanInProduction: false,
  germanFoodsInProduction: false,
}));

const mockExtra: { appVariant?: string } = {};
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: {
    get expoConfig() {
      return { extra: mockExtra };
    },
  },
}));

const NOT_ASKED: HealthPermissionStatus = {
  steps: "not_determined",
  calories: "not_determined",
  bodyWeight: "not_determined",
  heartRate: "not_determined",
  sleep: "not_determined",
};
const phone = (over: Partial<HealthPort> = {}) =>
  ({
    isAvailable: async () => true,
    getPermissionStatus: async () => NOT_ASKED,
    ...over,
  }) as HealthPort;

afterEach(() => jest.useRealTimers());

it("offers the language step only where there is a choice", () => {
  mockExtra.appVariant = "production";
  expect(offersLanguageStep()).toBe(false);
  mockExtra.appVariant = "staging";
  expect(offersLanguageStep()).toBe(true);
});

it("asks for health data on a phone that has it and wasn't asked", async () => {
  await expect(canAskForHealth(phone())).resolves.toBe(true);
});

it("doesn't ask where there is no health data", async () => {
  const getPermissionStatus = jest.fn(async () => NOT_ASKED);
  await expect(
    canAskForHealth(
      phone({ isAvailable: async () => false, getPermissionStatus }),
    ),
  ).resolves.toBe(false);
  expect(getPermissionStatus).not.toHaveBeenCalled();
});

it.each(["granted", "denied"] as const)(
  "never asks twice: one %s answer is enough",
  async (answer) => {
    await expect(
      canAskForHealth(
        phone({
          getPermissionStatus: async () => ({ ...NOT_ASKED, sleep: answer }),
        }),
      ),
    ).resolves.toBe(false);
  },
);

it("moves on when the phone fails to answer, or never does", async () => {
  await expect(
    canAskForHealth(
      phone({ isAvailable: () => Promise.reject(new Error("no")) }),
    ),
  ).resolves.toBe(false);

  jest.useFakeTimers();
  const silent = canAskForHealth(
    phone({ getPermissionStatus: () => new Promise(() => {}) }),
  );
  await jest.advanceTimersByTimeAsync(2000);
  await expect(silent).resolves.toBe(false);
});
