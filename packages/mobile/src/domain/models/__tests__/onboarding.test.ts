import {
  ONBOARDING_PAGES,
  type OnboardingPage,
  onboardingPagesFor,
  onboardingStep,
  pageAfter,
  pageBefore,
} from "../onboarding";

const ALL = { language: true, health: true };
const NONE = { language: false, health: false };

/** Walks a journey from its first page, by Continue or by Back. */
function walk(
  pages: readonly OnboardingPage[],
  from: OnboardingPage,
  move: typeof pageAfter,
) {
  const walked: OnboardingPage[] = [from];
  for (let at = move(from, pages); at; at = move(at, pages)) walked.push(at);
  return walked;
}

it("puts language first and health after the profile, for both paths", () => {
  expect(onboardingPagesFor("athlete", ALL)).toEqual(ONBOARDING_PAGES);
  expect(onboardingPagesFor("coach", ALL)).toEqual([
    "language",
    "welcome",
    "profile",
    "health",
    "role",
    "habits",
    "recommendation",
  ]);
});

it("keeps today's journey when neither step is offered", () => {
  expect(onboardingPagesFor("athlete", NONE)).toEqual([
    "welcome",
    "profile",
    "role",
    "habits",
    "nutrition",
    "train",
    "recommendation",
  ]);
});

it.each([
  ["athlete", ALL],
  ["athlete", NONE],
  ["coach", ALL],
  ["coach", NONE],
  [null, { language: true, health: false }],
] as const)("goes back the way it came (%s, %j)", (path, offers) => {
  const pages = onboardingPagesFor(path, offers);
  expect(walk(pages, pages[0]!, pageAfter)).toEqual(pages);
  expect(walk(pages, "recommendation", pageBefore)).toEqual(
    [...pages].reverse(),
  );
});

it("leaves a page this journey doesn't have for its neighbours", () => {
  const athlete = onboardingPagesFor("athlete", NONE);
  expect(pageAfter("language", athlete)).toBe("welcome");
  expect(pageBefore("language", athlete)).toBeNull();
  expect(pageAfter("health", athlete)).toBe("role");
  expect(pageBefore("health", athlete)).toBe("profile");
  const coach = onboardingPagesFor("coach", NONE);
  expect(pageAfter("nutrition", coach)).toBe("recommendation");
  expect(pageBefore("train", coach)).toBe("habits");
});

it("counts the health step only when there is one", () => {
  expect(onboardingStep("profile", true)).toEqual({ step: 1, total: 6 });
  expect(onboardingStep("health", true)).toEqual({ step: 2, total: 6 });
  expect(onboardingStep("train", true)).toEqual({ step: 6, total: 6 });
  expect(onboardingStep("role", false)).toEqual({ step: 2, total: 5 });
});
