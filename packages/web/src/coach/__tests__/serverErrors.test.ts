import "@persistence/i18n/web-coach";
import { loadLanguage, setCurrentLanguage, t } from "@persistence/i18n";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CoachApiError } from "../api/coachApi";

/** PER-246: a refused request reads in the coach's language, by its code. */
beforeAll(() => loadLanguage("de"));
afterEach(() => setCurrentLanguage("en"));

const FORM = { code: "form_not_found", message: "Form not found" };

describe("CoachApiError in the language on screen", () => {
  it("shows our own text for the code in German, and keeps the code", () => {
    setCurrentLanguage("de");
    const error = new CoachApiError(404, FORM);
    expect(error.message).toBe("Dieses Formular wurde nicht gefunden.");
    expect(error.code).toBe("form_not_found");
    expect(error.body).toEqual(FORM);
  });

  it("does the same for a route that sends its code in `error`", () => {
    setCurrentLanguage("de");
    expect(new CoachApiError(404, { error: "recipe_not_found" }).message).toBe(
      "Dieses Rezept wurde nicht gefunden.",
    );
  });

  it("keeps the English exactly as it was", () => {
    expect(new CoachApiError(404, FORM).message).toBe("Form not found");
    expect(new CoachApiError(404, { error: "recipe_not_found" }).message).toBe(
      "Request failed (404)",
    );
  });

  it("leaves the website's own messages alone", () => {
    setCurrentLanguage("de");
    expect(new CoachApiError(401, { message: "Signed out" }).message).toBe(
      "Signed out",
    );
  });

  it("falls back to the status text for a code it doesn't know", () => {
    const failed = () => new CoachApiError(418, { error: "teapot" }).message;
    expect(failed()).toBe("Request failed (418)");
    setCurrentLanguage("de");
    expect(failed()).toBe(t("common:api.failedStatus", { status: 418 }));
    expect(failed()).not.toBe("Request failed (418)");
  });
});
