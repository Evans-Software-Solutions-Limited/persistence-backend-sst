import type { Question } from "@/domain/models/coachForms";
import {
  agreedOn,
  consentOf,
} from "@/ui/containers/__tests__/translationConsentKit";
import {
  agreedOnly,
  canTurnOn,
  hasTypedAnswer,
  isLeftAsWritten,
  ownAgreements,
  shouldAsk,
  showsNotTranslated,
  takesTyping,
  typedAnswer,
} from "../translationConsent.service";

const q = (over: Partial<Question>): Question => ({
  id: "q",
  type: "long_text",
  prompt: "How was it?",
  required: false,
  ...over,
});

it("only a client whose coach writes in another language is asked, and once", () => {
  expect(shouldAsk(consentOf())).toBe(true);
  expect(shouldAsk(consentOf({ state: "off" }))).toBe(false);
  expect(canTurnOn(consentOf({ state: "off" }))).toBe(true);
  for (const c of [
    null,
    agreedOn(),
    consentOf({ differs: false }),
    consentOf({ role: "coach" }),
  ]) {
    expect(shouldAsk(c)).toBe(false);
    expect(canTurnOn(c)).toBe(false);
  }
});

it("only a coach is told it isn't translated", () => {
  const coach = consentOf({ role: "coach", state: "off" });
  expect(showsNotTranslated(coach)).toBe(true);
  expect(showsNotTranslated({ ...coach, state: "on" })).toBe(false);
  expect(showsNotTranslated({ ...coach, differs: false })).toBe(false);
  expect(showsNotTranslated(consentOf())).toBe(false);
  expect(showsNotTranslated(null)).toBe(false);
  // Not under a number, a blank or nothing at all.
  expect(isLeftAsWritten([null, "Heavy"], coach)).toBe(true);
  expect(isLeftAsWritten([null, "", "12.5"], coach)).toBe(false);
});

it("keeps translations only while agreed", () => {
  const note = { text: "a", translations: { text: "b" } };
  expect(agreedOnly(note, agreedOn())).toBe(note);
  expect(agreedOnly(note, null).translations).toBeUndefined();
  expect(agreedOnly(note, consentOf()).translations).toBeUndefined();
  const plain: { text: string; translations?: unknown } = { text: "a" };
  expect(agreedOnly(plain, null)).toBe(plain);
});

it("lists a client's own agreements, and one still on after a language change", () => {
  expect(ownAgreements(null)).toEqual([]);
  const stillOn = agreedOn({ differs: false });
  expect(
    ownAgreements([
      consentOf({ role: "coach" }),
      consentOf({ differs: false, state: "off" }),
      stillOn,
    ]),
  ).toEqual([stillOn]);
});

describe("what counts as typed", () => {
  const yesNo = q({ type: "yes_no", detailsIfYes: true });
  it("their own words, not choices, numbers or hidden details", () => {
    const typed = (question: Question, answer: unknown) =>
      hasTypedAnswer([question], () => answer as never);
    expect(typed(q({}), "My knee hurts")).toBe(true);
    expect(typed(q({ type: "short_text" }), "Knee")).toBe(true);
    expect(typed(yesNo, { value: true, details: "Left knee" })).toBe(true);
    expect(typed(yesNo, { value: false, details: "Left knee" })).toBe(false);
    expect(typed(yesNo, true)).toBe(false);
    expect(typed(q({}), "12")).toBe(false);
    expect(typed(q({}), undefined)).toBe(false);
    expect(typed(q({ type: "scale" }), 4)).toBe(false);
  });

  it("knows which questions take typing", () => {
    expect(takesTyping(yesNo)).toBe(true);
    expect(takesTyping(q({ type: "yes_no" }))).toBe(false);
    expect(takesTyping(q({ type: "number" }))).toBe(false);
  });

  it("finds the typed answer of a response", () => {
    const response = {
      version: { id: "v", version: 1, questions: [q({})] },
      answers: { q: "Tight" },
    } as never;
    expect(typedAnswer(response, "q")).toBe("Tight");
    expect(typedAnswer(response, "gone")).toBeNull();
    expect(typedAnswer(null, "q")).toBeNull();
  });
});
