import { setCurrentLanguage } from "@persistence/i18n";

import type { Question } from "@/domain/models/coachForms";
import { answerForm, type AnswerValues } from "../formAnswerForms";
import { amountResolver, prepareAmount } from "../planForms";
import {
  SCHEDULE_REFUSALS,
  SCHEDULE_SERVER_FIELDS,
  blankValues,
  scheduleResolver,
  toNewSession,
} from "../scheduleSessionForms";

const questions: Question[] = [
  { id: "n", type: "number", prompt: "Weight", required: true, max: 1000 },
  { id: "y", type: "yes_no", prompt: "Sore?", required: true },
  {
    id: "c",
    type: "single_choice",
    prompt: "Pick",
    required: false,
    options: ["Yes", "No"],
  },
];

const options = { fields: {}, shouldUseNativeValidation: false } as never;

const messages = async (
  resolver: (v: never, c: unknown, o: never) => unknown,
  values: unknown,
) => {
  const { errors } = (await resolver(values as never, {}, options)) as {
    errors: Record<string, { message?: string }>;
  };
  return Object.fromEntries(
    Object.entries(errors).map(([k, v]) => [k, v.message]),
  );
};

afterEach(() => setCurrentLanguage("en"));

describe("form problems follow the language between two checks", () => {
  it("in an athlete's form, from one schema", async () => {
    const form = answerForm(questions);
    const values: AnswerValues = {
      q0: "1001",
      q1: { value: null, details: "" },
    };
    expect(await messages(form.resolver as never, values)).toEqual({
      q0: "Enter 1,000 or less.",
      q1: "This question needs an answer.",
    });
    setCurrentLanguage("de");
    expect(await messages(form.resolver as never, values)).toEqual({
      q0: "Gib höchstens 1.000 ein.",
      q1: "Diese Frage braucht eine Antwort.",
    });
    expect(form.serverMap.n!.message).toBe("Prüfe diese Antwort.");
  });

  it("sends the same answers in either language", () => {
    const form = answerForm(questions);
    const english = form.toApiAnswers({
      q0: "82.5",
      q1: { value: true, details: "" },
      q2: "Yes",
    });
    setCurrentLanguage("de");
    expect(
      form.toApiAnswers({
        q0: "82,5",
        q1: { value: true, details: "" },
        q2: "Yes",
      }),
    ).toEqual(english);
    expect(english).toEqual({ n: 82.5, y: true, c: "Yes" });
  });

  it("in a plan item's amount", async () => {
    const values = { amount: "" };
    const resolver = amountResolver as never;
    expect((await messages(resolver, values)).amount).toBe("Enter an amount.");
    setCurrentLanguage("de");
    expect((await messages(resolver, values)).amount).toBe(
      "Gib eine Menge ein.",
    );
    expect(prepareAmount({ amount: "1,5" }).amount).toBe(1.5);
  });

  it("in the schedule sheet, its server fields and refusals", async () => {
    const resolver = scheduleResolver(false) as never;
    const values = { ...blankValues({ start: new Date(2027, 0, 4, 9) }) };
    const bad = { ...values, date: "", time: "x" };
    expect(await messages(resolver, bad)).toEqual({
      date: "Pick a date.",
      time: "Use a 24-hour time, like 07:00.",
    });
    const sent = toNewSession(values, "Europe/London");
    setCurrentLanguage("de");
    expect(await messages(resolver, bad)).toEqual({
      date: "Wähle ein Datum.",
      time: "Verwende das 24-Stunden-Format, z. B. 07:00.",
    });
    expect(SCHEDULE_SERVER_FIELDS.location!.message).toBe(
      "Der Ort darf höchstens 200 Zeichen haben.",
    );
    expect(SCHEDULE_REFUSALS.session_cancelled).toBe(
      "Dieser Termin wurde abgesagt.",
    );
    expect(toNewSession(values, "Europe/London")).toEqual(sent);
  });
});
