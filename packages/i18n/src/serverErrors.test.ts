import { describe, expect, it } from "vitest";
import "./server";
import { SUPPORTED_LANGUAGES, serverErrorText } from "./index";
import de from "../catalogues/de/errors.json";
import en from "../catalogues/en/errors.json";

const german = (body: unknown) => serverErrorText(body, "de");

describe("serverErrorText", () => {
  it("leaves English to the server's own message", () => {
    expect(
      serverErrorText({ code: "goal_not_found", error: "Goal not found" }),
    ).toBeNull();
    expect(serverErrorText({ error: "ai_daily_limit" }, "en")).toBeNull();
  });

  it("finds the text by `code`, or by a code in `error`", () => {
    expect(german({ code: "goal_not_found", error: "Goal not found" })).toBe(
      de.goal_not_found,
    );
    expect(german({ error: "ai_daily_limit" })).toBe(de.ai_daily_limit);
    expect(german({ error: "manual_meal_plans", message: "x" })).toBe(
      de.manual_meal_plans,
    );
  });

  it("tells apart the messages one code covers", () => {
    const { workout, programme, other } = de.not_found;
    const said = (message: string) => german({ code: "not_found", message });
    expect(said(en.not_found.workout)).toBe(workout);
    expect(said(en.not_found.programme)).toBe(programme);
    expect(said("Something new wasn't found")).toBe(other);
    expect(german({ error: "not_found" })).toBe(other);
  });

  it("keeps one text for a code whose message has details in it", () => {
    expect(
      german({
        code: "subscription_cancel_failed",
        error: "Failed to cancel subscription: No such subscription",
      }),
    ).toBe(de.subscription_cancel_failed);
  });

  it("knows the sign-in check, which sends no code", () => {
    expect(german({ message: "Unauthorized" })).toBe(de.unauthorized);
    expect(german({ message: "Signed out" })).toBeNull();
  });

  it("has nothing to say about anything else", () => {
    for (const body of [
      null,
      undefined,
      {},
      "text",
      { error: "deviceToken must not be empty" },
      { code: "never_heard_of_it", message: "Developer text" },
      { code: "toString", message: "x" },
      { error: { code: "INVALID_SCHEMA", message: "Invalid request" } },
    ])
      expect(german(body)).toBeNull();
  });

  it("has an `other` for every code with several messages", () => {
    expect(SUPPORTED_LANGUAGES).toContain("de");
    for (const [code, entry] of Object.entries(en))
      if (typeof entry === "object")
        expect(Object.keys(entry), code).toContain("other");
  });
});
