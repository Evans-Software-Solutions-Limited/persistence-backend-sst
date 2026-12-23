import { setCurrentLanguage } from "@persistence/i18n";
import { serverFieldIssues } from "../serverErrors";

const refusal = {
  status: 422,
  body: { validation: [{ path: "/displayName" }] },
};

afterEach(() => setCurrentLanguage("en"));

describe("a refused field the server gave no message for", () => {
  it("follows the language in use when the form is refused", () => {
    expect(serverFieldIssues(refusal)).toEqual([
      { path: "displayName", message: "Check this." },
    ]);
    setCurrentLanguage("de");
    expect(serverFieldIssues(refusal)).toEqual([
      { path: "displayName", message: "Bitte prüfen." },
    ]);
  });
});
