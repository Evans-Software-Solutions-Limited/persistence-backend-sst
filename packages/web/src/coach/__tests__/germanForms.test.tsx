import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { FormEditorContainer } from "../forms/FormEditorContainer";
import { areaLabel, weightLine } from "../lib/adherence";
import {
  GROUP_TITLES,
  QUESTION_TYPES,
  afterLabel,
  defaultRule,
  formatAnswer,
  sendSentence,
  shortDate,
} from "../lib/forms";
import { notShared } from "../lib/sharing";
import { whoResolver, whoServerFields } from "../lib/whoForm";
import { fakeApi, renderCoach } from "./helpers";

/** PER-246: the coach web's forms, adherence and sharing text in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});
const switchTo = (language: "en" | "de") =>
  act(() => setCurrentLanguage(language));

describe("forms text in German", () => {
  it("translates the labels held in constants", () => {
    switchTo("de");
    expect(QUESTION_TYPES[0]!.label).toBe("Kurzer Text");
    expect(GROUP_TITLES.on_join).toBe("Startformulare");
    expect(notShared()).toBe("Nicht geteilt");
    expect(areaLabel([{ area: "Calories", value: "6/7" }])).toBe(
      "Einhaltung: Kalorien 6/7",
    );
  });

  it("counts, writes dates and numbers the German way", () => {
    switchTo("de");
    expect(afterLabel(24)).toBe("1 Tag nach dem Versand");
    expect(afterLabel(48)).toBe("2 Tage nach dem Versand");
    expect(shortDate("2025-10-26T12:00:00")).toBe("So., 26. Okt.");
    expect(
      weightLine([{ weightKg: 82 }, { weightKg: 82.4 }] as Parameters<
        typeof weightLine
      >[0]),
    ).toBe("82,4 kg · +0,4");
    expect(
      formatAnswer(
        { id: "q", type: "number", prompt: "", required: false, unit: "h" },
        7.5,
      ),
    ).toBe("7,5 h");
  });

  it("writes the send sentence as one German sentence", () => {
    const rule = defaultRule("weekly");
    const who = { all: false, count: 1 };
    expect(sendSentence(rule, who)).toBe(
      "1 client gets it every Sunday at 09:00, due Monday 12:00, with a reminder Sunday 18:00 if it's not done.",
    );
    switchTo("de");
    expect(sendSentence(rule, who)).toBe(
      "1 Kunde erhält es jeden Sonntag um 09:00. Fällig: Montag 12:00. Erinnerung, falls es nicht erledigt ist: Sonntag 18:00.",
    );
    expect(sendSentence(defaultRule("once"), { all: true, count: 0 })).toBe(
      "Alle deine Kunden erhalten es einmalig und sofort.",
    );
  });

  it("changes an open editor, and its problem, with the language", async () => {
    renderCoach(<FormEditorContainer />, {
      route: "/coach/library/forms/new",
      path: "/coach/library/forms/new",
      api: fakeApi(),
    });
    fireEvent.change(await screen.findByLabelText("Question"), {
      target: { value: " " },
    });
    expect(await screen.findAllByText("Write the question.")).not.toHaveLength(
      0,
    );
    switchTo("de");
    expect(await screen.findAllByText("Schreib die Frage.")).not.toHaveLength(
      0,
    );
    expect(screen.getByLabelText("Name des Formulars")).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Frage hinzufügen" }),
    ).toBeTruthy();
  });

  it("checks a client's name in the language in use then", async () => {
    const check = async () =>
      (
        await whoResolver(
          { first: "", last: "", contact: "", goal: "", notes: "" },
          undefined,
          { fields: {}, shouldUseNativeValidation: false },
        )
      ).errors.first?.message;
    expect(await check()).toBe("Add a first name.");
    switchTo("de");
    expect(await check()).toBe("Gib einen Vornamen ein.");
    expect(whoServerFields().contactEmail).toMatchObject({
      message: "Gib eine E-Mail-Adresse ein.",
    });
  });
});
