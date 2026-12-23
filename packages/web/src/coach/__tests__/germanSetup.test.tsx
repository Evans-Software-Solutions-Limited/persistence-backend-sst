import { act, cleanup, screen } from "@testing-library/react";
import { loadLanguage, setCurrentLanguage } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { draftError } from "../lib/draft";
import {
  buildLibrary,
  checklistSummary,
  formatKcal,
  inviteMailto,
  questionTypeLabel,
  readyLines,
} from "../lib/setup";
import { saveFailureMessage } from "../setup/saveFailure";
import { SetupContainer } from "../setup/SetupContainer";
import {
  PLANS,
  PROFILE_ID,
  SCHEDULES,
  FORMS,
  detail,
  fakeApi,
  renderCoach,
} from "./helpers";

/** PER-246: the set-up step's text, counts, numbers and messages in German. */

beforeAll(() => loadLanguage("de"));
afterEach(() => {
  cleanup();
  setCurrentLanguage("en");
});

const item = (refId: string | null, config = {}) => ({
  refId,
  sortOrder: 0,
  config,
});

describe("set-up in German", () => {
  it("counts, numbers and weekdays follow the language", () => {
    const lib = buildLibrary(FORMS, SCHEDULES, PLANS);
    const forms = [item("a"), item("b")];
    setCurrentLanguage("de");
    expect(checklistSummary("starter_form", [item("a")], lib, "Lena")).toBe(
      "1 Formular · wird gesendet, wenn Lena beitritt",
    );
    expect(checklistSummary("starter_form", forms, lib, "Lena")).toBe(
      "2 Formulare · werden gesendet, wenn Lena beitritt",
    );
    expect(formatKcal(2450)).toBe("2.450");
    expect(questionTypeLabel("yes_no")).toBe("Ja / Nein");
    const weekly = SCHEDULES.find((s) => s.trigger === "weekly")!;
    const lines = readyLines(
      detail({
        setup: {
          repeating_form: [
            item(weekly.id, {
              override: { weekday: 1, timeLocal: "09:00" },
            }),
          ],
        },
      }),
      lib,
    );
    expect(lines[0]).toMatch(/, Montags 09:00$/);
    expect(saveFailureMessage(["meal_plan", "resource"])).toContain(
      "Ernährungsplan und Materialien",
    );
    const mail = inviteMailto({
      email: "lena@example.com",
      clientFirst: "Lena",
      coachName: "Alex",
      code: "ABC",
      link: "https://example.com",
      days: 1,
    });
    expect(decodeURIComponent(mail)).toContain("Der Code gilt noch 1 Tag.");
  });

  it("a form message is in the language in use", () => {
    const long = [item(null, { text: "x".repeat(1001) })];
    expect(draftError("welcome_message", long)).toBe(
      "Keep the message under 1,000 characters.",
    );
    setCurrentLanguage("de");
    expect(draftError("welcome_message", long)).toBe(
      "Die Nachricht darf höchstens 1.000 Zeichen lang sein.",
    );
  });

  it("the open page changes with the language", async () => {
    renderCoach(<SetupContainer />, {
      api: fakeApi(),
      route: `/coach/clients/invited/${PROFILE_ID}/setup`,
      path: "/coach/clients/invited/:profileId/setup",
    });
    expect(await screen.findByText("Set up Lena")).toBeTruthy();
    act(() => setCurrentLanguage("de"));
    expect(screen.getByText("Lena einrichten")).toBeTruthy();
    expect(screen.getByText("Vorschau als Lena")).toBeTruthy();
    expect(
      screen.getByText("Formular aus deiner Bibliothek hinzufügen"),
    ).toBeTruthy();
  });
});
